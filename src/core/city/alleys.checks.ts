// What every city's alley clutter keeps to (#1216), shared by alleys.test.ts
// (a seeded sample) and alleys.sweep.test.ts (every seed, both tiers). Each
// check returns its failures, so a test names them all.
import { FOOT, LAYER } from '../world/layers';
import { overlapDepth } from '../world/placement';
import { view } from '../world/world';
import { cityWorld, type CityWorld } from '../world/city';
import {
	ALLEY_ITEMS,
	ALLEYS,
	alleyPlacements,
	alleysIn,
	alleyTriangles,
	pieceBox,
	STAIN_ITEMS,
	WALL_ITEMS,
	type Alley
} from './alleys';
import { GATHER_SLACK, trianglesFrom } from './budget';
import { dressCity, type Placement } from './dressing';
import { evacuate } from './evacuation';
import { Panes } from './glass';
import { groundTop } from './ground';
import { streetDoorsOf, type StreetDoor } from './interior';
import { itemSize, type ItemRef } from './kits';
import { CITY, SIDEWALK, type CityLayout } from './layout';
import { levelsOf, tramStairRects } from './levels';
import { cityLayout, setCitySwitches } from './simCity';

export interface AlleyCity {
	readonly seed: number;
	readonly lowPower: boolean;
	readonly layout: CityLayout;
	readonly world: CityWorld;
	readonly alleys: readonly Alley[];
	readonly pieces: readonly Placement[];
}

/** A city's alleys, laid round its world as render/city/biome lays them. */
export function alleyCity(seed: number, lowPower: boolean): AlleyCity {
	setCitySwitches('');
	const layout = cityLayout('', seed);
	const dressing = dressCity(layout, { lowPower });
	const evacuation = evacuate(layout, { lowPower }, dressing);
	const world = cityWorld(layout, {
		extraCars: evacuation.cars,
		placements: [...dressing, ...evacuation.cars]
	});
	const alleys = alleysIn(world, { lowPower });
	return { seed, lowPower, layout, world, alleys, pieces: alleyPlacements(alleys) };
}

const KINDS = new Set<ItemRef>(Object.values(ALLEY_ITEMS));
const at = (c: AlleyCity, p: Placement) =>
	`seed ${c.seed}${c.lowPower ? ' low' : ''} ${p.item} at ${p.x.toFixed(1)},${p.z.toFixed(1)}`;

/** Only the kit's own kinds, every kind somewhere, and a fair number of walls dressed. */
export function kinds(c: AlleyCity): string[] {
	const out: string[] = [];
	for (const p of c.pieces) if (!KINDS.has(p.item)) out.push(`${at(c, p)}: not an alley kind`);
	if (c.alleys.length < 100) out.push(`seed ${c.seed}: only ${c.alleys.length} walls dressed`);
	return out;
}

/** Metres on plan from (x, z) to a door's opening. */
function toDoor(d: StreetDoor, x: number, z: number): number {
	const ux = d.b[0] - d.a[0],
		uz = d.b[1] - d.a[1];
	const t = Math.min(1, Math.max(0, ((x - d.a[0]) * ux + (z - d.a[1]) * uz) / (ux * ux + uz * uz)));
	return Math.hypot(d.a[0] + ux * t - x, d.a[1] + uz * t - z);
}

/**
 * Never in a door's way (#1065): every street, back and party door of every
 * building near, its opening and the ground a stride out from it.
 */
export function doors(c: AlleyCity): string[] {
	const out: string[] = [];
	const cache = new Map<number, readonly StreetDoor[]>();
	const doorsOf = (id: number) => {
		let d = cache.get(id);
		if (!d) cache.set(id, (d = streetDoorsOf(c.layout, id)));
		return d;
	};
	for (const p of c.pieces) {
		const [w, , d] = itemSize(p.item);
		const r = WALL_ITEMS.includes(p.item) ? w / 2 : Math.hypot(w, d) / 2;
		c.layout.buildings.forEach((b, id) => {
			const q = b.parts[0]!;
			const far = Math.hypot(
				Math.max(q.x0 - p.x, 0, p.x - q.x1),
				Math.max(q.z0 - p.z, 0, p.z - q.z1)
			);
			if (far > r + 4) return;
			for (const door of doorsOf(id)) {
				if (door.y0 > p.y + 3) continue;
				// The opening itself, and a stride out in front of it.
				const ox = (door.a[0] + door.b[0]) / 2 + door.out[0] * 1.2,
					oz = (door.a[1] + door.b[1]) / 2 + door.out[1] * 1.2;
				if (toDoor(door, p.x, p.z) < r + 0.05 || Math.hypot(ox - p.x, oz - p.z) < r + 0.6)
					out.push(
						`${at(c, p)}: in a door of building ${id}${door.party !== undefined ? ' (party)' : door.back ? ' (back)' : ''}`
					);
			}
		});
	}
	return out;
}

/** No piece but a stain in front of a pane of real glass. */
export function panes(c: AlleyCity): string[] {
	const out: string[] = [];
	const glass = new Panes(c.layout);
	for (const p of c.pieces) {
		if (STAIN_ITEMS.includes(p.item)) continue;
		const [w, h] = itemSize(p.item);
		for (const { pane } of glass.near({ x: p.x, y: p.y + h / 2, z: p.z }, Math.max(w, h) / 2))
			out.push(`${at(c, p)}: before pane ${pane.id}`);
	}
	return out;
}

/** The backs only: off the streets and their pavements, off every stair and ramp, in the hold. */
export function backs(c: AlleyCity): string[] {
	const out: string[] = [];
	const lv = levelsOf(c.layout);
	const stairs = [...lv.ramps, ...tramStairRects(lv.tram, 0)];
	for (const p of c.pieces) {
		for (const s of c.layout.streets) {
			const half = s.width / 2 + SIDEWALK + ALLEYS.fromStreet - 0.01;
			const [across, along] = s.axis === 'x' ? [p.z, p.x] : [p.x, p.z];
			if (Math.abs(across - s.at) < half && along > s.from && along < s.to)
				out.push(`${at(c, p)}: on or by a street`);
		}
		if (stairs.some((r) => p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1))
			out.push(`${at(c, p)}: on a stair or ramp`);
		if (p.x < CITY.x0 || p.x > CITY.x1 || p.z < CITY.z0 || p.z > CITY.z1)
			out.push(`${at(c, p)}: out of the hold`);
	}
	return out;
}

/**
 * Each on its floor: a thing stood on the ground there, a stain just over it
 * (flat), a wall box up its wall between knee and head height.
 */
export function grounded(c: AlleyCity): string[] {
	const out: string[] = [];
	for (const p of c.pieces) {
		const wall = WALL_ITEMS.includes(p.item);
		const g = wall ? null : groundTop(c.layout, p.x, p.z);
		if (STAIN_ITEMS.includes(p.item)) {
			if (Math.abs(p.y - (g! + ALLEYS.stainLift)) > 1e-6)
				out.push(`${at(c, p)}: not flat on the ground`);
			if (itemSize(p.item)[1] !== 0) out.push(`${at(c, p)}: a stain with height`);
		} else if (!wall && Math.abs(p.y - g!) > 1e-6) out.push(`${at(c, p)}: off the ground`);
		if (p.scale !== 1 || p.tip) out.push(`${at(c, p)}: scaled or tipped`);
	}
	return out;
}

/** In nothing the pilot meets (a wall box only against its own wall), nor in another piece. */
export function clear(c: AlleyCity): string[] {
	const out: string[] = [];
	const solid = view(c.world, FOOT | LAYER.FOOTWAY, LAYER.RAILS);
	// As alleys tests them (PROBE tall at least), a hair smaller: touching is not standing in.
	const boxOf = (p: Placement) => {
		const b = pieceBox(p.item, p.x, p.y, p.z, p.yaw);
		return { ...b, half: { x: b.half.x - 0.03, y: b.half.y - 0.005, z: b.half.z - 0.03 } };
	};
	const boxes = c.pieces.map(boxOf);
	c.pieces.forEach((p, i) => {
		const b = boxes[i]!;
		if (!WALL_ITEMS.includes(p.item))
			for (const o of solid)
				if (overlapDepth(b, o) > 0.02) {
					out.push(`${at(c, p)}: in something the pilot meets`);
					break;
				}
		for (let k = 0; k < i; k++)
			if (overlapDepth(b, boxes[k]!) > 0.02) out.push(`${at(c, p)}: in ${c.pieces[k]!.item}`);
	});
	return out;
}

/** Each wall's cluster under its cap. */
export function capped(c: AlleyCity): string[] {
	return c.alleys
		.filter((a) => alleyTriangles(a.pieces) > ALLEYS.triangles)
		.map(
			(a) =>
				`seed ${c.seed} building ${a.building} wall ${a.face}: ${alleyTriangles(a.pieces)} triangles`
		);
}

/** The spec's budget: at most this many triangles the alleys add to any frame at street height (#1216). */
export const ALLEY_FRAME = 8000;

/** What the alleys add to the heaviest frame from an eye on a `step` m grid at street height. */
export function worstAdded(
	c: AlleyCity,
	step: number
): { triangles: number; at: [number, number] } {
	let worst = { triangles: 0, at: [0, 0] as [number, number] };
	for (let x = CITY.x0; x <= CITY.x1; x += step)
		for (let z = CITY.z0; z <= CITY.z1; z += step) {
			const n = trianglesFrom(c.pieces, [x, 2, z], c.lowPower, GATHER_SLACK);
			if (n > worst.triangles) worst = { triangles: n, at: [x, z] };
		}
	return worst;
}
