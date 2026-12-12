import { expect } from 'vitest';
import { cityWorld, footBoxes, groundBoxes } from '../world/city';
import { createFootWorld, type FootWorld } from '../onfoot/world';
import { createPilot, PILOT } from '../onfoot/pilot';
import { walkTo, type Waypoint } from '../onfoot/walk';
import { furnishOfficeFloor } from './office';
import { LIFT, SKIN, type Interior, type StreetDoor, type XZ } from './interior';
import type { CityLayout } from './layout';
import { openingApproach, storeyOpenings, type StoreyOpening } from './openings';
import { obstacle, walkable } from './walkable.checks';

/**
 * The footbridges' doors (#996), shared by the sample (bridgeWalk.test) and
 * the sweep (bridgeWalk.sweep.test): every end a working door, on a floor
 * whose stair it reaches with nothing in the way, and the pilot across.
 */

/** The pilot's world as the game builds it: the footbridges walkable, the offices furnished. */
export function walkWorld(layout: CityLayout): FootWorld {
	const world = cityWorld(layout);
	return createFootWorld(layout, footBoxes(world), {
		ground: groundBoxes(world),
		offices: true
	});
}

/** The door an opening became in its building's inside, and the floor it is on. */
export function doorOf(
	inside: Interior,
	o: StoreyOpening
): { door: StreetDoor; floor: number } | null {
	const door = inside.doors.find(
		(d) => d.onto?.kind === o.onto.kind && d.onto.index === o.onto.index && sameSide(d, o)
	);
	if (!door) return null;
	const floor = inside.floors.findIndex((f) => Math.abs(f.y - (o.y0 + LIFT)) < 1e-6);
	return floor < 0 ? null : { door, floor };
}

/** Does segment a-b pass through rect `r` (sampled every 10 cm)? */
function crosses(a: XZ, b: XZ, r: { x0: number; x1: number; z0: number; z1: number }): boolean {
	const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.1));
	for (let k = 0; k <= n; k++) {
		const x = a[0] + ((b[0] - a[0]) * k) / n,
			z = a[1] + ((b[1] - a[1]) * k) / n;
		if (x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1) return true;
	}
	return false;
}

const sameSide = (d: StreetDoor, o: StoreyOpening) =>
	(o.axis === 'x' ? d.out[0] : d.out[1]) === o.out;

/** A point `d` metres in from the door's middle (negative: out on the bridge). */
function inFrom(door: StreetDoor, d: number): Waypoint {
	const m: XZ = [(door.a[0] + door.b[0]) / 2, (door.a[1] + door.b[1]) / 2];
	return { x: m[0] - door.out[0] * d, z: m[1] - door.out[1] * d, within: 0.4 };
}

/**
 * Every bridge end in `bridges` has a door: the opening's interior door, on
 * the floor its sill is, with the stair reached from inside it on the bare
 * floor and the furnished one, and no furniture standing in front of it.
 */
export function checkDoors(
	layout: CityLayout,
	interiorOf: (id: number) => Interior,
	bridges: readonly number[]
) {
	const bad: string[] = [];
	const openings = storeyOpenings(layout);
	for (const i of bridges) {
		const ends = openings.filter((o) => o.onto.index === i);
		if (ends.length !== 2) bad.push(`bridge ${i}: ${ends.length} working ends`);
		for (const o of ends) {
			const at = `bridge ${i} building ${o.building}`;
			const inside = interiorOf(o.building);
			const found = doorOf(inside, o);
			if (!found) {
				bad.push(`${at}: no door on a floor`);
				continue;
			}
			const { door, floor: k } = found;
			const f = inside.floors[k]!;
			// Cut through that floor's outer wall.
			const cut = f.perimeter.some((w) => w.doors.some((s) => s.y0 === f.y && s.u1 - s.u0 > 2));
			if (!cut) bad.push(`${at}: floor ${k} has no hole for it`);
			const placed = furnishOfficeFloor(inside, k);
			// Nothing standing in its way: the floor OPENING_APPROACH in from the doorway, its
			// width, clear of furniture, the partitions' panels included.
			const r = openingApproach(o);
			for (const q of placed)
				if (obstacle(q, f) && q.x > r.x0 && q.x < r.x1 && q.z > r.z0 && q.z < r.z1)
					bad.push(`${at}: ${q.item} in front of the door`);
			// Nor a partition or column across it.
			for (const w of f.walls)
				if (w.kind !== 'lift' && crosses(w.a, w.b, r))
					bad.push(`${at}: a ${w.kind} wall across the way in`);
			for (const [x, z] of f.columns)
				if (x > r.x0 - 0.3 && x < r.x1 + 0.3 && z > r.z0 - 0.3 && z < r.z1 + 0.3)
					bad.push(`${at}: a column in the way in`);
			const inner: XZ = [inFrom(door, SKIN + 0.5).x, inFrom(door, SKIN + 0.5).z];
			for (const [label, list] of [
				['bare', []],
				['furnished', placed]
			] as const) {
				const grid = walkable(inside, k, list);
				const seen = grid.reach(grid.near(inside.stair.door));
				const c = grid.near(inner);
				if (c < 0 || !seen[c])
					bad.push(`${at}: the ${label} floor ${k} cuts it off from the stair`);
			}
		}
	}
	expect(bad).toEqual([]);
}

/**
 * The pilot walks from a metre and a half inside one end's door, out through
 * it, along the deck and in through the other into the floor beyond, never
 * dropping off the deck.
 */
export function checkCrossing(layout: CityLayout, world: FootWorld, i: number) {
	const ends = storeyOpenings(layout).filter((o) => o.onto.index === i);
	expect(ends, `bridge ${i}`).toHaveLength(2);
	const [from, to] = ends.map((o) => doorOf(world.interior(o.building), o)!.door) as [
		StreetDoor,
		StreetDoor
	];
	const b = layout.bridges[i]!;
	const start = inFrom(from, 1.5);
	const path: Waypoint[] = [inFrom(from, -1.5), inFrom(to, -1.5), inFrom(to, 2.5)];
	const pilot = createPilot({ x: start.x, y: b.y + LIFT, z: start.z }, 0);
	const out = walkTo(pilot, path, world, PILOT, { seconds: 60 });
	expect(out.reached, `bridge ${i}: waypoints reached`).toBe(path.length);
	expect(out.pilot.position.y, `bridge ${i}: on the far floor`).toBeCloseTo(b.y + LIFT, 3);
	expect(out.lowest, `bridge ${i}: never off the deck`).toBeGreaterThan(b.y - 0.01);
}

/** The pilot on the deck cannot step through a rail: walked square at it, still between them. */
export function checkRails(layout: CityLayout, world: FootWorld, i: number) {
	const b = layout.bridges[i]!;
	const mid = { x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2 };
	for (const side of [-1, 1]) {
		const far =
			b.axis === 'z' ? { x: mid.x + side * 20, z: mid.z } : { x: mid.x, z: mid.z + side * 20 };
		const pilot = createPilot({ x: mid.x, y: b.y, z: mid.z }, 0);
		const out = walkTo(pilot, [far], world, PILOT, { seconds: 6 });
		const p = out.pilot.position;
		expect(p.x > b.x0 && p.x < b.x1 && p.z > b.z0 && p.z < b.z1, `bridge ${i} rail ${side}`).toBe(
			true
		);
		expect(p.y, `bridge ${i} rail ${side}: on the deck`).toBeCloseTo(b.y, 3);
	}
}
