/**
 * The depots' bunkers (#1074), checked for every depot of a city: shared by
 * the sample (bunker.test) and the sweep over every seed (bunker.sweep.test, #472).
 *
 * Each depot has a reachable entrance (its blast door a street door, the
 * sidewalk clear before it), a rack inside its room, and a path from the
 * street to the rack the pilot really walks, through the foot world the game
 * builds (core/onfoot/world: the door, the landing, the stair, the room). The
 * room is dug out of the hold's floor and lidded for the machines, never near
 * the road tunnel, and too small a way in for any machine or foe.
 */
import { expect } from 'vitest';
import { bunkerAir, BUNKER, roomAir, type Bunker } from '../city/bunker';
import { groundTop } from '../city/ground';
import { interiorFor } from '../city/interior';
import { macrossCity } from '../city/levels';
import type { CityLayout, Rect } from '../city/layout';
import { tunnelPlan } from '../city/tunnel';
import type { Box } from '../collision/proxy';
import { topOver } from '../world/placement';
import { createFootWorld } from '../onfoot/world';
import { createPilot, PILOT } from '../onfoot/pilot';
import { walkTo, type Waypoint } from '../onfoot/walk';
import { cityWorld, footBoxes, groundBoxes } from '../world/city';
import { LAYER, SOLID } from '../world/layers';
import { BODY_KINDS, heightOf, type BodyKind } from '../world/contact';
import { rackAt } from './repair';
import { depotsOf, withDepots, type Depot } from './depots';

/** A city as the game lays it with Repair on: its tunnel, its bunkers. */
export function bunkerCity(seed: number): CityLayout {
	return withDepots(macrossCity(seed, { tunnel: true }));
}

const inside = (r: Rect, x: number, z: number, pad = 0) =>
	x > r.x0 + pad && x < r.x1 - pad && z > r.z0 + pad && z < r.z1 - pad;
const within = (outer: Rect, r: Rect, pad = 0) =>
	r.x0 >= outer.x0 + pad - 1e-6 &&
	r.x1 <= outer.x1 - pad + 1e-6 &&
	r.z0 >= outer.z0 + pad - 1e-6 &&
	r.z1 <= outer.z1 - pad + 1e-6;

/** Does upright box `b` hold the point, strictly? */
function holds(b: Box, x: number, y: number, z: number): boolean {
	if (Math.abs(b.orientation.y) > 1e-6) return false;
	return (
		Math.abs(x - b.center.x) < b.half.x - 1e-6 &&
		Math.abs(y - b.center.y) < b.half.y - 1e-6 &&
		Math.abs(z - b.center.z) < b.half.z - 1e-6
	);
}

/** The top of the highest box of `boxes` over (x, z) no higher than `under`. */
function topUnder(boxes: readonly Box[], x: number, z: number, under: number): number {
	let best = -Infinity;
	for (const b of boxes) {
		const t = topOver(b, x, z);
		if (t !== null && t <= under + 1e-6 && t > best) best = t;
	}
	return best;
}

/** Points on a grid over `r`, `step` apart, kept `pad` inside it. */
function grid(r: Rect, step: number, pad: number): [number, number][] {
	const out: [number, number][] = [];
	for (let x = r.x0 + pad; x <= r.x1 - pad + 1e-9; x += step)
		for (let z = r.z0 + pad; z <= r.z1 - pad + 1e-9; z += step) out.push([x, z]);
	return out;
}

/** The way from the sidewalk before the blast door to the rack, as a player walks it. */
export function wayToRack(d: Depot): { start: Waypoint; path: Waypoint[] } {
	const b = d.bunker!;
	const door = d.doors[0]!;
	const o = d.out;
	const at = (p: { x: number; z: number }, k: number, within = 0.5): Waypoint => ({
		x: p.x + o.x * k,
		z: p.z + o.z * k,
		within
	});
	const head = { x: b.flight.to[0], z: b.flight.to[1] };
	const foot = { x: b.flight.from[0], z: b.flight.from[1] };
	return {
		start: at(door, 4),
		path: [at(door, 1.5, 0.4), at(door, -1, 0.4), at(head, 0.3), at(foot, -1), at(d.rack, 1.2, 0.4)]
	};
}

/** Every check of #1074 over the city's depots. */
export function checkBunkers(layout: CityLayout): void {
	const depots = depotsOf(layout);
	expect(depots.length, 'depots').toBeGreaterThanOrEqual(2);
	const world = cityWorld(layout);
	const solids = world.boxes.filter((e) => e.layers & SOLID).map((e) => e.box);
	const foot = createFootWorld(layout, footBoxes(world), { ground: groundBoxes(world) });
	const t = layout.tunnel;
	for (const d of depots) {
		const at = `seed ${layout.seed} depot ${d.building}`;
		const b = d.bunker as Bunker;
		expect(b, `${at}: a bunker`).toBeTruthy();
		const building = layout.buildings[d.building]!;
		// The blockhouse is the building; it and the room keep to the lot it took.
		expect(building.parts).toHaveLength(1);
		expect(within(building.lot, b.house), `${at}: blockhouse on the lot`).toBe(true);
		expect(within(b.foot, b.room), `${at}: room under the apron`).toBe(true);
		expect(b.ground, `${at}: on the street's level`).toBe(0);
		// Never under or beside the road tunnel (#1037): nothing of it pokes through.
		if (t) {
			const p = tunnelPlan(t);
			const near = [b.room, b.house].some(
				(r) => r.x0 < p.x1 + 6 && r.x1 > p.x0 - 6 && r.z0 < p.z1 + 6 && r.z1 > p.z0 - 6
			);
			expect(near, `${at}: clear of the tunnel`).toBe(false);
		}
		// The rack: in the room's air, on its floor, out of reach from the apron over it.
		const air = roomAir(b);
		expect(inside(air, d.rack.x, d.rack.z, 0.3), `${at}: rack in the room`).toBe(true);
		expect(d.rack.y).toBe(b.deep);
		const racks = [{ building: d.building, at: d.rack }];
		const above = { x: d.rack.x, y: groundTop(layout, d.rack.x, d.rack.z), z: d.rack.z };
		expect(rackAt(racks, above), `${at}: not through the ceiling`).toBeNull();
		// Dug out: no solid in the room's air; its floor under it; the lid over it past the blockhouse.
		const pastHouse = grid(air, 1.5, 0.2).filter(([x, z]) => !inside(b.house, x, z, -0.01));
		for (const [x, z] of grid(air, 1.5, 0.2)) {
			for (const y of [b.deep + 0.5, (b.deep + b.ground) / 2, b.ground - 0.2])
				expect(
					solids.some((s) => holds(s, x, y, z)),
					`${at}: solid in the air at ${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)}`
				).toBe(false);
			expect(topUnder(solids, x, z, b.deep + 0.01)).toBeCloseTo(b.deep, 5);
		}
		for (const [x, z] of pastHouse)
			expect(topUnder(solids, x, z, b.ground + 1), `${at}: lid`).toBeCloseTo(
				b.ground + BUNKER.lid,
				5
			);
		// The bounds hold the room's air, and its floor is the room's.
		const mid = bunkerAir(b);
		const c = { x: (mid.min.x + mid.max.x) / 2, y: b.deep + 1, z: (mid.min.z + mid.max.z) / 2 };
		expect(world.bounds.inside(c, 0.3), `${at}: bounds`).toBe(true);
		expect(world.bounds.floorAt(c.x, c.z, c.y)).toBe(b.deep);
		expect(world.bounds.floorAt(c.x, c.z, b.ground + 0.25)).toBe(0);
		// Its inside: the blast door a street door at the landing, two floors, one flight.
		const inside_ = interiorFor(layout, d.building);
		expect(inside_.doors).toHaveLength(1);
		expect(inside_.doors[0]!.street).toBe(true);
		expect(inside_.floors.map((f) => f.y)).toEqual([b.floor, b.deep]);
		expect(inside_.stair.flights).toHaveLength(1);
		// The entrance reached from the sidewalk, and the rack from the entrance, on foot.
		const { start, path } = wayToRack(d);
		const y0 = groundTop(layout, start.x, start.z);
		const pilot = createPilot({ x: start.x, y: y0, z: start.z }, Math.atan2(-d.out.x, -d.out.z));
		const walked = walkTo(pilot, path, foot, PILOT, { seconds: 40 });
		expect(walked.reached, `${at}: walked to the rack (${walked.reached} of ${path.length})`).toBe(
			path.length
		);
		expect(rackAt(racks, walked.pilot.position), `${at}: kit in reach`).not.toBeNull();
		// And back up and out to the street.
		const back = walkTo(walked.pilot, [...path].reverse().slice(1).concat([start]), foot, PILOT, {
			seconds: 40
		});
		expect(back.reached, `${at}: walked back out`).toBe(path.length);
		expect(back.pilot.position.y).toBeGreaterThan(b.ground);
	}
}

/** No machine nor foe fits through a blast door (#1074): each wider or taller than it. */
export function checkTooBig(): void {
	const machines: BodyKind[] = [
		'guardian',
		'battloid',
		'parked',
		'regult',
		'glaug',
		'queadluun',
		'torrak',
		'battlesuit'
	];
	for (const k of machines) {
		const wide = BODY_KINDS[k].wall.radius * 2;
		expect(wide > BUNKER.door.width || heightOf(k) > BUNKER.door.height, `${k} fits the door`).toBe(
			true
		);
		// And no foe stands in the room's height (#1037's rule, the room's air).
		if (
			k === 'regult' ||
			k === 'glaug' ||
			k === 'queadluun' ||
			k === 'torrak' ||
			k === 'battlesuit'
		)
			expect(heightOf(k)).toBeGreaterThan(BUNKER.depth);
	}
	expect(LAYER.HOLD & SOLID).toBeTruthy();
}
