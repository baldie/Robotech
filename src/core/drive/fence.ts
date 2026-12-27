/**
 * Streets and sidewalks only (#810, David): the places a driven car may not
 * go, though nothing there stands taller than its kerb step (DRIVE.kerb,
 * 0.45 m) to stop it. A park's lawn rises 0.35 m, a flight of stairs climbs in
 * 0.4 m risers, a station's stair in 0.22 m ones, and a lobby's floor is level
 * with its doorway: each would take a car. The road ramps and the bridges are
 * streets (#297) and are not fenced.
 *
 * The fence is plain rectangles, a park's lawns cut along its paths (#2274,
 * #3314), made once from the city's layout, the same on every side that builds
 * it from the same seed, so it is rules, not state. The car is pushed off them
 * as off a wall (drive/drive stepDrive), but softly: no damage and no bump for
 * the ear, since the kerb it meets is no crash. The pilot on foot never meets
 * them.
 *
 * Engine-free, as the rest of core.
 */
import { box, type Box, type BoxSlope } from '../collision/proxy';
import type { Cut } from '../collision/cuts';
import type { CityLayout } from '../city/layout';
import { grassAreas, overGrass } from '../city/grass';
import { levelsOf, stairOf, TRAM_STAIR, type TramStairParts } from '../city/levels';
import type { XZ } from '../city/ways';
import type { FootSurroundings } from '../onfoot/exit';
import { localeOf } from '../world/locale';
import { partBox } from '../world/structure';

/** What a fence keeps a car off. */
export type FenceKind = 'lawn' | 'stairs' | 'building' | 'edge';

/** One rectangle a car keeps off, on plan, from `y0` to `y1`. */
export interface FenceRect {
	readonly kind: FenceKind;
	/** Which building it keeps a car out of (its index in the layout), for a `building`. */
	readonly building?: number;
	readonly x0: number;
	readonly x1: number;
	readonly z0: number;
	readonly z1: number;
	readonly y0: number;
	readonly y1: number;
	/** Its footprint when it is no rectangle (a lawn between a park's paths, #3314): convex; x/z are its box. */
	readonly poly?: readonly XZ[];
	/** A building's slanted roof: over it is nothing to keep off (#3299). */
	readonly slope?: BoxSlope;
}

/** How high a ground-level fence (a lawn) stands over its base: over any car's roof. */
const FENCE_RISE = 4;

/**
 * Every rectangle a car keeps off in `layout` (#810): the parks' lawns (not
 * the boulevard's median, which is level with the road and driven across, #2840,
 * nor the avenue's, whose planter is taller than the kerb step anyway), every flight of stairs to a terrace or a
 * deck, the tram stations' stairs, and every building's footprint (its walls
 * stop the car already; this keeps it out through a wide door or a lobby).
 */
export function driveFence(layout: CityLayout): FenceRect[] {
	const out: FenceRect[] = [];
	for (const a of grassAreas(layout)) {
		if (a.kind !== 'park') continue;
		// A lawn lies on its ground: the fence stands from a kerb under its top.
		const y0 = a.y - 0.6;
		const { x0, x1, z0, z1, poly } = a;
		const y1 = a.y + FENCE_RISE;
		out.push({ kind: 'lawn', x0, x1, z0, z1, y0, y1, ...(poly ? { poly } : {}) });
	}
	const levels = levelsOf(layout);
	for (const r of levels.ramps) {
		if (r.kind !== 'stairs') continue;
		out.push({
			kind: 'stairs',
			x0: r.x0,
			x1: r.x1,
			z0: r.z0,
			z1: r.z1,
			y0: r.y0,
			y1: r.y1 + FENCE_RISE
		});
	}
	if (levels.tram)
		for (const s of levels.tram.stations) out.push(tramStairFence(stairOf(levels.tram, s)));
	layout.buildings.forEach((b, building) => {
		for (const p of b.parts) {
			// A pre-built building's ramp (#1406, the parking garage's): driven up, as a road's.
			if (b.prefab && p.shape === 'wedge') continue;
			const { x0, x1, z0, z1, y0, y1 } = p;
			const { slope } = partBox(p);
			out.push({
				...{ kind: 'building', building, x0, x1, z0, z1, y0, y1 },
				...(slope ? { slope } : {})
			});
		}
	});
	out.push(...edgeStrips(layout));
	// The yard's fence, before the way into the Earth town (#2905).
	for (const r of layout.mesa?.keeps ?? [])
		out.push({ kind: 'edge', ...r, y0: -FENCE_RISE, y1: layout.mesa!.keepTall });
	return out;
}

/**
 * What the Cyclone keeps off (#2894): the insides of buildings (you leave it outside
 * and run in) and the edge of the map. Streets, yards and open sand
 * are all its own.
 */
export function rideFence(layout: CityLayout): FenceRect[] {
	return driveFence(layout).filter((f) => f.kind === 'building' || f.kind === 'edge');
}

/** How deep the strip past an open place's ground is (m): further than a car goes in a step. */
const EDGE = 20;

/** Taller than anything jumps (#3299), as the yard's fence is (../earth/mesa `KEEP_TALL`). */
const EDGE_TALL = 60;

/** The four strips past the ground of a place with no walls (#2889): none in the ship's hold. */
function edgeStrips(layout: CityLayout): FenceRect[] {
	const { ground: g, shell } = localeOf(layout);
	if (shell) return [];
	const out = { x0: g.x0 - EDGE, x1: g.x1 + EDGE, z0: g.z0 - EDGE, z1: g.z1 + EDGE };
	return [
		{ ...out, x1: g.x0 },
		{ ...out, x0: g.x1 },
		{ ...out, z1: g.z0 },
		{ ...out, z0: g.z1 }
	].map((r) => ({ kind: 'edge', ...r, y0: -FENCE_RISE, y1: EDGE_TALL }));
}

/**
 * How low a station stair's slab hangs before a car could meet it (#1855):
 * over the tallest car's roof (the van's, 2.04 m) on its kerb step, with room.
 * Higher up, the stair is open road under its slabs, between its posts.
 */
export const STAIR_HEADROOM = 3;

/**
 * A station stair's fence (#1855): only the foot of its first flight, the
 * steps whose slabs hang under STAIR_HEADROOM and could take a car up them.
 * The rest of the stair stands high over the street on its posts, and a car
 * drives under it; its posts and low slabs stop it as walls (core/world/structure).
 */
export function tramStairFence(parts: TramStairParts): FenceRect {
	const low = parts.steps.filter((st) => st.y - TRAM_STAIR.slab < STAIR_HEADROOM);
	return {
		kind: 'stairs',
		x0: Math.min(...low.map((st) => st.x0)),
		x1: Math.max(...low.map((st) => st.x1)),
		z0: Math.min(...low.map((st) => st.z0)),
		z1: Math.max(...low.map((st) => st.z1)),
		y0: 0,
		y1: Math.max(...low.map((st) => st.y)) + FENCE_RISE
	};
}

/** The plan grid the fence is looked up through, m a cell. */
const CELL = 64;

/** Whether (x, z) lies on any fence at a car standing at `y` (its wheels). */
export function fencedAt(
	fence: readonly FenceRect[],
	x: number,
	z: number,
	y: number
): FenceRect | null {
	for (const f of fence) if (overGrass(f, x, z) && y + 0.45 < f.y1 && y + 1.5 > f.y0) return f;
	return null;
}

/** A convex footprint's edges as upright cuts of a box centred at (cx, cz). */
function edgeCuts(poly: readonly XZ[], cx: number, cz: number): Cut[] {
	const next = (i: number) => poly[(i + 1) % poly.length]!;
	// Which way round it runs, so every normal points out.
	const turn = Math.sign(poly.reduce((a, p, i) => a + p[0] * next(i)[1] - next(i)[0] * p[1], 0));
	return poly.flatMap((p, i) => {
		const q = next(i);
		const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
		if (l < 1e-6) return [];
		const normal = { x: (turn * (q[1] - p[1])) / l, y: 0, z: (turn * (p[0] - q[0])) / l };
		return [{ normal, offset: normal.x * (p[0] - cx) + normal.z * (p[1] - cz) }];
	});
}

/**
 * The fence as boxes near a point (#810), the shape the car's step asks the
 * walls in (onfoot/exit FootSurroundings), so the same push keeps it off both.
 * A building `fallen` says is down keeps nothing off its rubble (#2894).
 */
export function fenceWorld(
	fence: readonly FenceRect[],
	fallen: (building: number) => boolean = () => false
): FootSurroundings {
	const cells = new Map<number, Box[]>();
	const buildings = new Map<Box, number>();
	const key = (i: number, j: number) => i * 65536 + j;
	const boxes = fence.map((f): Box => {
		const center = { x: (f.x0 + f.x1) / 2, y: (f.y0 + f.y1) / 2, z: (f.z0 + f.z1) / 2 };
		const half = { x: (f.x1 - f.x0) / 2, y: (f.y1 - f.y0) / 2, z: (f.z1 - f.z0) / 2 };
		const whole = box(center, half);
		if (f.slope) return { ...whole, slope: f.slope };
		return f.poly ? { ...whole, cuts: edgeCuts(f.poly, center.x, center.z) } : whole;
	});
	fence.forEach((f, n) => {
		if (f.building !== undefined) buildings.set(boxes[n]!, f.building);
		for (let i = Math.floor(f.x0 / CELL); i <= Math.floor(f.x1 / CELL); i++)
			for (let j = Math.floor(f.z0 / CELL); j <= Math.floor(f.z1 / CELL); j++) {
				const k = key(i, j);
				let list = cells.get(k);
				if (!list) cells.set(k, (list = []));
				list.push(boxes[n]!);
			}
	});
	const out: Box[] = [];
	return {
		near(x, z, reach, y0, y1) {
			out.length = 0;
			for (let i = Math.floor((x - reach) / CELL); i <= Math.floor((x + reach) / CELL); i++)
				for (let j = Math.floor((z - reach) / CELL); j <= Math.floor((z + reach) / CELL); j++)
					for (const b of cells.get(key(i, j)) ?? []) {
						if (out.includes(b)) continue;
						const home = buildings.get(b);
						if (home !== undefined && fallen(home)) continue;
						if (b.center.y + b.half.y < y0 || b.center.y - b.half.y > y1) continue;
						if (Math.abs(b.center.x - x) > reach + b.half.x) continue;
						if (Math.abs(b.center.z - z) > reach + b.half.z) continue;
						out.push(b);
					}
			return out;
		}
	};
}
