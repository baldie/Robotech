/**
 * Getting about on open ground (#2895): the way from one spot to another round
 * whatever stands there, for a body that keeps to no street. guide/roam walks a
 * grid of crossings; this crosses yards and sand, and goes round houses.
 *
 * What stands is read off the place's one box set (core/world), so a new kind
 * of building, ruin or trunk is in the way the moment it is in the world. Each
 * is a rect on plan (a rock with cut-off corners, its own outline: #3120) grown
 * by the body's own reach, and a shortest way bends only at those shapes'
 * corners. Shapes that overlap (a trunk by a wall) are one
 * lump, so nothing tries to squeeze between them. What is low is climbed over,
 * and a house that has come down is a pile to walk on.
 *
 * Engine-free, nothing random, no clock: the same world gives the same way.
 */
import { groundTop } from '../city/ground';
import type { Building, CityLayout, Rect } from '../city/layout';
import { pileLieAt, rubbleShape, type RubbleShape } from '../city/ruin';
import { isPanel } from '../city/breakables';
import { placeRect } from '../city/prefabs';
import { reachOf } from '../collision/reach';
import type { Vec3 } from '../math';
import { LAYER } from '../world/layers';
import { localeOf } from '../world/locale';
import { isGone, type World, type WorldBox } from '../world/world';
import { isHomeId } from './homePrefabs';
import { isRuinId, openRuin } from './ruinPlans';
import { markOf, standsAlone, wentSince, type TownMark } from './townMark';

/** How big one is that gets about: how near its middle comes to what stands (m), and how tall a thing it climbs or walks under. */
export interface Bulk {
	readonly body: number;
	readonly climb: number;
	readonly head?: number;
}

/** A spot on plan. */
export interface Spot {
	readonly x: number;
	readonly z: number;
}

export const OPEN_GROUND = {
	/**
	 * A body's middle keeps this far off what stands (m); its way is laid `clear` further out, so it never
	 * scrapes along. Over half a Scout's 3.75 m width, and as much as lets it between the gas station's
	 * pumps, 4.49 m apart (#3963).
	 */
	body: 2.09,
	clear: 0.15,
	/** What is no taller than this it climbs over (m): a car, a van, a lamp post lying down. */
	climb: 2.1,
	/** What starts higher than this is over its head (m): it walks under (Scout is 2.5 m tall). */
	head: 2.6,
	/** It keeps this far in from the ground's edge (m). */
	edge: 5,
	/** Corners tried in one search before it settles for the nearest it got. */
	most: 160
} as const;

/** What a body on the ground could be stopped by: not the ground itself, nor what is under or over it. */
export const STANDS = LAYER.BUILDING | LAYER.STRUCTURE | LAYER.CAR | LAYER.POST | LAYER.DRESSING;
/** Wider than this either way (m) is the place's own edge, which `edge` keeps to. */
export const EDGE_WIDE = 200;

/** Something standing on the ground: its rect as built, and whose. What it goes round is its `plan`, where it has one. */
export interface Standing extends Rect {
	readonly top: number;
	/** The building it is a part of; absent for anything else. */
	readonly building?: number;
	readonly plan?: readonly Spot[];
}

export interface OpenGround {
	/** What it goes round, as it stands. */
	readonly standing: readonly Standing[];
	/** The nearest spot to `p` it can stand on: `p` itself when that is free. */
	free(p: Spot): Spot;
	/** Whether it could go straight from `a` to `b`. */
	straight(a: Spot, b: Spot): boolean;
	/** The spots to walk through from `a` to `b`, the last as near `b` as it can get; `a` is left out. */
	way(a: Spot, b: Spot): Spot[];
	/** `p` put back out of whatever it is inside, by the body's own reach: to somewhere in `reach`, if there is anywhere. */
	out(p: Spot, reach?: Reach): Spot;
	/** How high what it walks on is at (x, z). */
	height(x: number, z: number): number;
}

export const grown = (r: Rect, by: number): Rect => ({
	x0: r.x0 - by,
	x1: r.x1 + by,
	z0: r.z0 - by,
	z1: r.z1 + by
});

/** One side of a shape: inside it where x·X + z·Z < at. (x, z) is a unit vector. */
interface Edge {
	readonly x: number;
	readonly z: number;
	readonly at: number;
}
/** A convex shape on plan. */
export interface Shape {
	readonly edges: readonly Edge[];
	readonly corners: readonly Spot[];
	/** Off a `plan`, not a rect. */
	readonly plan?: true;
}

export const rectShape = ({ x0, x1, z0, z1 }: Rect): Shape => ({
	edges: [
		{ x: -1, z: 0, at: -x0 },
		{ x: 1, z: 0, at: x1 },
		{ x: 0, z: -1, at: -z0 },
		{ x: 0, z: 1, at: z1 }
	],
	corners: [
		{ x: x0, z: z0 },
		{ x: x0, z: z1 },
		{ x: x1, z: z0 },
		{ x: x1, z: z1 }
	]
});

/** The shape inside `plan` (convex, anticlockwise from above with z up the page), every side moved out `by`. */
export function planShape(plan: readonly Spot[], by: number): Shape {
	const edges = plan.map((a, i): Edge => {
		const b = plan[(i + 1) % plan.length]!;
		const l = apart(a, b);
		const [x, z] = [(b.z - a.z) / l, (a.x - b.x) / l];
		return { x, z, at: x * a.x + z * a.z + by };
	});
	// Where each side meets the one before it.
	const corners = edges.flatMap((e, i) => crossing(edges[(i || edges.length) - 1]!, e) ?? []);
	return { edges, corners, plan: true };
}

/** This near a slanting side (m) is on it, not in: its corners are rounded. A rect's are exact. */
const rim = (s: Shape) => (s.plan ? 1e-9 : 0);
export const inside = (s: Shape, p: Spot) =>
	s.edges.every((e) => e.x * p.x + e.z * p.z < e.at - rim(s));
/** Whether two shapes share any ground: they do unless a side of one has the whole of the other beyond it. */
function overlap(a: Shape, b: Shape): boolean {
	const parts = (s: Shape, o: Shape) =>
		s.edges.some((e) => o.corners.every((c) => e.x * c.x + e.z * c.z >= e.at));
	return !parts(a, b) && !parts(b, a);
}
/** `p` moved square onto the side `e`, `pad` past it. */
function onto(e: Edge, p: Spot, pad: number): Spot {
	if (e.z === 0) return { x: e.x * (e.at + pad), z: p.z };
	if (e.x === 0) return { x: p.x, z: e.z * (e.at + pad) };
	const by = e.at + pad - e.x * p.x - e.z * p.z;
	return { x: p.x + e.x * by, z: p.z + e.z * by };
}
const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);

/** How far along a→b (0..1) the line first enters `s`'s inside; null when it never does. Along an edge is outside. */
export function enters(s: Shape, a: Spot, b: Spot): number | null {
	let t0 = 0;
	let t1 = 1;
	const dx = b.x - a.x;
	const dz = b.z - a.z;
	for (const e of s.edges) {
		const past = e.x * a.x + e.z * a.z - e.at;
		const going = e.x * dx + e.z * dz;
		if (Math.abs(going) < 1e-9) {
			if (past >= -rim(s)) return null;
		} else if (going < 0) t0 = Math.max(t0, -past / going);
		else t1 = Math.min(t1, -past / going);
	}
	return t1 - t0 > 1e-6 ? t0 : null;
}

/** The rect `s` is in, as x0, x1, z0, z1: a line or a spot that keeps out of that keeps out of it. */
export function aboutOf(s: Shape): number[] {
	const r = boundsOf(s.corners);
	// A rect's sides are exact. A plan's corners are rounded.
	const by = s.plan ? 1e-6 : 0;
	return [r.x0 - by, r.x1 + by, r.z0 - by, r.z1 + by];
}

/** `aboutOf`, as a rect: what `planGrid` files a shape under. */
export const shapeRect = (s: Shape): Rect => {
	const [x0, x1, z0, z1] = aboutOf(s) as [number, number, number, number];
	return { x0, x1, z0, z1 };
};

/** Whether the line a→b keeps right out of the rect at `i` in `about` (`aboutOf`, one after another), so nothing in there is met. */
export const misses = (about: readonly number[], i: number, a: Spot, b: Spot): boolean =>
	(a.x <= about[i]! && b.x <= about[i]!) ||
	(a.x >= about[i + 1]! && b.x >= about[i + 1]!) ||
	(a.z <= about[i + 2]! && b.z <= about[i + 2]!) ||
	(a.z >= about[i + 3]! && b.z >= about[i + 3]!);

/** In `openFloor`'s `seen`, for a lump: not looked yet, and nothing in the way. */
const UNSEEN = -2;
const CLEAR = -1;

/** Where two sides cross; null when they run alongside each other. */
function crossing(a: Edge, b: Edge): Spot | null {
	const det = a.x * b.z - a.z * b.x;
	if (Math.abs(det) < 1e-6) return null;
	return { x: (a.at * b.z - b.at * a.z) / det, z: (a.x * b.at - b.x * a.at) / det };
}

/** As far as one can get: no more than `most` metres from `from`. */
export interface Reach {
	readonly from: Spot;
	readonly most: number;
}
/** Whether `q` is in `reach`, but for rounding. */
const within = (q: Spot, reach: Reach | undefined) =>
	!reach || apart(q, reach.from) <= reach.most + 1e-9;

/** A 2D cell grid over plan-space rects: exact same hits as a linear scan, without scanning the whole town. */
export interface PlanGrid<T> {
	/** Every item whose rect covers `(x, z)`, in insertion order. */
	at(x: number, z: number): readonly T[];
	/** Calls `fn` once per item whose rect overlaps `[x0, x1] × [z0, z1]`. */
	inRect(
		x0: number,
		x1: number,
		z0: number,
		z1: number,
		fn: (item: T, index: number) => void
	): void;
	/** The same grid less the items at `went`: every other keeps its index. This one is left as it is. */
	without(went: readonly number[]): PlanGrid<T>;
}

/** The cells of a `planGrid`, `cell` m across, each with the indices of what is in it. */
type Cells = ReadonlyMap<number, readonly number[]>;
const cellKey = (cx: number, cz: number) => (cx + 10_000) * 20_000 + (cz + 10_000);
function eachCell(r: Rect, cell: number, fn: (key: number) => void): void {
	const cx0 = Math.floor(r.x0 / cell);
	const cx1 = Math.floor(r.x1 / cell);
	const cz0 = Math.floor(r.z0 / cell);
	const cz1 = Math.floor(r.z1 / cell);
	for (let cx = cx0; cx <= cx1; cx++) for (let cz = cz0; cz <= cz1; cz++) fn(cellKey(cx, cz));
}

export function planGrid<T>(
	items: readonly T[],
	rectOf: (item: T) => Rect,
	cell = 24
): PlanGrid<T> {
	const cells = new Map<number, number[]>();
	for (let idx = 0; idx < items.length; idx++)
		eachCell(rectOf(items[idx]!), cell, (k) => {
			const list = cells.get(k);
			if (list) list.push(idx);
			else cells.set(k, [idx]);
		});
	return gridOver(items, rectOf, cell, cells);
}

function gridOver<T>(
	items: readonly T[],
	rectOf: (item: T) => Rect,
	cell: number,
	cells: Cells
): PlanGrid<T> {
	const key = cellKey;
	// Each made when it is first asked for: most cells of a town never are.
	const byCell = new Map<number, readonly T[]>();
	const EMPTY: readonly T[] = [];
	const seen = new Int32Array(items.length);
	let stamp = 0;
	return {
		at(x, z) {
			const k = key(Math.floor(x / cell), Math.floor(z / cell));
			let found = byCell.get(k);
			if (!found) {
				const list = cells.get(k);
				if (!list) return EMPTY;
				byCell.set(k, (found = list.map((i) => items[i]!)));
			}
			return found;
		},
		inRect(x0, x1, z0, z1, fn) {
			const cx0 = Math.floor(x0 / cell);
			const cx1 = Math.floor(x1 / cell);
			const cz0 = Math.floor(z0 / cell);
			const cz1 = Math.floor(z1 / cell);
			if (cx0 === cx1 && cz0 === cz1) {
				const list = cells.get(key(cx0, cz0));
				if (!list) return;
				for (let i = 0; i < list.length; i++) {
					const idx = list[i]!;
					fn(items[idx]!, idx);
				}
				return;
			}
			if (++stamp === 0x7fffffff) {
				seen.fill(0);
				stamp = 1;
			}
			for (let cx = cx0; cx <= cx1; cx++)
				for (let cz = cz0; cz <= cz1; cz++) {
					const list = cells.get(key(cx, cz));
					if (!list) continue;
					for (let i = 0; i < list.length; i++) {
						const idx = list[i]!;
						if (seen[idx] === stamp) continue;
						seen[idx] = stamp;
						fn(items[idx]!, idx);
					}
				}
		},
		without(went) {
			const left = new Map(cells);
			for (const idx of went)
				eachCell(rectOf(items[idx]!), cell, (k) => {
					const list = left.get(k)?.filter((i) => i !== idx);
					if (list?.length) left.set(k, list);
					else left.delete(k);
				});
			return gridOver(items, rectOf, cell, left);
		}
	};
}

/**
 * The nearest spot to `p` that no shape is `holding` (`p` itself when it is in none), of
 * those in `reach`; null when none is. It is off a side of one it is inside, or, in a
 * notch, where two of their sides cross (#3554): a side of one alone could be right
 * through to its far one. A shape met on the way out counts as one it is in.
 */
function pushedOut(
	holding: (q: Spot) => Shape[],
	p: Spot,
	pad: number,
	reach?: Reach
): Spot | null {
	const held = holding(p);
	if (!held.length) return p;
	for (;;) {
		const edges = held.flatMap((s) => s.edges);
		const spots = edges.map((e) => onto(e, p, pad));
		if (held.length > 1) {
			const out = edges.map((e): Edge => ({ ...e, at: e.at + pad }));
			out.forEach((a, i) => {
				for (const b of out.slice(i + 1)) {
					const q = crossing(a, b);
					if (q) spots.push(q);
				}
			});
		}
		spots.sort((a, b) => apart(a, p) - apart(b, p));
		let met: Shape[] = [];
		const best = spots.find((q) => {
			if (!within(q, reach)) return false;
			const by = holding(q);
			met = by.filter((o) => !held.includes(o));
			return !by.length || met.length > 0;
		});
		if (!met.length) return best ?? null;
		held.push(...met);
	}
}

/** `pushedOut` of `shapes`, each of them looked at: what the quicker look is held to (./openGround.checks). */
export const pushed = (shapes: readonly Shape[], p: Spot, pad: number, reach?: Reach) =>
	pushedOut((q) => shapes.filter((o) => inside(o, q)), p, pad, reach);

/**
 * Where one at `from` that would go to `to` ends up on `floor`, no more than `most` metres
 * off (#3554): the nearest it can get to `to` in one go, or where it is. One already
 * inside something comes out of it at that pace.
 */
export function stepOn(floor: Pick<OpenGround, 'out'>, from: Spot, to: Spot, most: number): Spot {
	const reach = { from, most };
	const spot = floor.out(to, reach);
	if (within(spot, reach)) return spot;
	const out = floor.out(from);
	const d = apart(out, from);
	if (d < 1e-9) return { x: from.x, z: from.z };
	const k = Math.min(1, most / d);
	return { x: from.x + (out.x - from.x) * k, z: from.z + (out.z - from.z) * k };
}

export function boundsOf(plan: readonly Spot[]): Rect {
	let x0 = Infinity;
	let x1 = -Infinity;
	let z0 = Infinity;
	let z1 = -Infinity;
	for (const { x, z } of plan) {
		if (x < x0) x0 = x;
		if (x > x1) x1 = x;
		if (z < z0) z0 = z;
		if (z > z1) z1 = z;
	}
	return { x0, x1, z0, z1 };
}

/** Which shapes overlap, as one number a lump. Every two are looked at, or those `near` (of the same shapes, by `shapeRect`) files together. */
export function lumpsOf(shapes: readonly Shape[], near?: PlanGrid<Shape>): number[] {
	const lump = shapes.map((_, k) => k);
	joinUp(lump, [...lump], shapes, near);
	return lump;
}
/** `lumpsOf` for the shapes `of` alone, each put down in `lump` as on its own: what any of them overlaps is of them too. */
function joinUp(
	lump: number[],
	of: readonly number[],
	shapes: readonly Shape[],
	near?: PlanGrid<Shape>
): void {
	const root = (k: number): number => (lump[k] === k ? k : (lump[k] = root(lump[k]!)));
	for (const i of of) {
		const a = shapes[i]!;
		const meet = (b: Shape, j: number) => {
			if (j > i && overlap(a, b)) lump[root(j)] = root(i);
		};
		if (near) {
			const r = shapeRect(a);
			near.inRect(r.x0, r.x1, r.z0, r.z1, meet);
		} else for (let j = i + 1; j < shapes.length; j++) meet(shapes[j]!, j);
	}
	for (const k of of) lump[k] = root(k);
}

/** Whether `at` is in a part of the standing ruin `prefab` that ground Invid cannot get into: all of it, but for an open one. */
function enclosed({ id, x, z, yaw }: NonNullable<Building['prefab']>, at: Spot): boolean {
	const open = openRuin(id);
	if (!open) return true;
	if (!open.shut) return false;
	const r = placeRect(open.shut, x, z, yaw);
	return at.x > r.x0 && at.x < r.x1 && at.z > r.z0 && at.z < r.z1;
}

/**
 * The open ground of `layout` with `boxes` standing on it, less the buildings
 * `fallen`. Made for a world as it stands: `openGroundOf` keeps it.
 */
export function openGround(
	layout: CityLayout,
	boxes: readonly WorldBox[],
	fallen: readonly number[] = [],
	/** Whose: a Scout's. */
	by: Bulk = OPEN_GROUND
): OpenGround {
	return layGround(layout, boxes, fallen, by).ground;
}

/** Open ground that props can be taken out of (#4470). */
interface Laid {
	readonly ground: OpenGround;
	/**
	 * The ground as it would be made without `went`, each of them a box it was made with that
	 * `standsAlone`. A new one, whether or not they were in its way: this one is left as it is.
	 */
	without(went: readonly WorldBox[]): Laid;
}

function layGround(
	layout: CityLayout,
	boxes: readonly WorldBox[],
	fallen: readonly number[],
	by: Bulk
): Laid {
	const head = by.head ?? by.climb + 1;
	const { ground } = localeOf(layout);
	const standing: Standing[] = [];
	const low: Standing[] = [];
	/** Where in those two each prop's box is; in neither, it is in nobody's way. */
	const standingAt = new Map<WorldBox, number>();
	const lowAt = new Map<WorldBox, number>();
	const plans = new Set<WorldBox['plan']>();
	// A pre-built home (#2912) is many boxes: its walls and its garage are one thing to go round. Its porch's
	// deck is a step up, and it takes no notice of a post.
	const homes = new Map<number, Standing>();
	for (const e of boxes) {
		const { box, layers, building, plan, placement } = e;
		if (!(layers & STANDS)) continue;
		// A fence (#2912) it walks through, and it goes over (core/city/street).
		if (placement && isPanel(placement.item)) continue;
		if (building !== undefined && fallen.includes(building)) continue;
		const r = reachOf(box);
		if (r.x > EDGE_WIDE || r.z > EDGE_WIDE) continue;
		const { center: c } = box;
		const top = c.y + r.y;
		// A garage door sunk underground when open (#3435) is no obstacle at all.
		if (top <= 0) continue;
		const it: Standing = {
			...(plan ? boundsOf(plan) : { x0: c.x - r.x, x1: c.x + r.x, z0: c.z - r.z, z1: c.z + r.z }),
			top,
			...(building !== undefined ? { building } : {}),
			...(plan ? { plan } : {})
		};
		const prefab = building !== undefined ? layout.buildings[building]?.prefab : undefined;
		const home = !!prefab && isHomeId(prefab.id);
		// An enclosed ruin is one thing to go round, like a home: its doorways are too narrow for ground Invid.
		// An open one (water tower, gas station) is its separate parts, so they walk between its legs and
		// under its canopy, but for the shop at the back of the gas station, which is enclosed too (#3963).
		const closedRuin = !!prefab && isRuinId(prefab.id) && enclosed(prefab, c);
		const wall =
			(closedRuin || Math.min(r.x, r.z) > 0.5) &&
			top > by.climb &&
			c.y - r.y <= (closedRuin ? head : 1);
		if ((home || closedRuin) && !wall && top > by.climb) continue;
		if (building !== undefined && (home || closedRuin) && wall) {
			const had = homes.get(building) ?? it;
			homes.set(building, {
				building,
				x0: Math.min(had.x0, it.x0),
				x1: Math.max(had.x1, it.x1),
				z0: Math.min(had.z0, it.z0),
				z1: Math.max(had.z1, it.z1),
				top: Math.max(had.top, top)
			});
			continue;
		}
		// Over its head: it walks under.
		if (c.y - r.y > head) continue;
		if (top - groundTop(layout, c.x, c.z) <= by.climb) {
			if (placement) lowAt.set(e, low.length);
			low.push(it);
		} else if (!plan) {
			if (placement) standingAt.set(e, standing.length);
			standing.push(it);
		} else if (!plans.has(plan)) {
			plans.add(plan);
			standing.push(it);
		}
	}
	standing.push(...homes.values());
	const piles: RubbleShape[] = fallen.map((id) => rubbleShape(layout, id));
	const heightOver =
		(lowGrid: PlanGrid<Standing>): OpenGround['height'] =>
		(x, z) => {
			let y = groundTop(layout, x, z);
			for (const r of lowGrid.at(x, z))
				if (x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1) y = Math.max(y, r.top);
			for (const p of piles) y = Math.max(y, pileLieAt(p, x, z) ?? y);
			return y;
		};
	const laid = (floor: LaidFloor, lowGrid: PlanGrid<Standing>): Laid => ({
		ground: floor.ground,
		without(went) {
			const at = (where: ReadonlyMap<WorldBox, number>) => went.flatMap((e) => where.get(e) ?? []);
			const lowWent = at(lowAt);
			const left = lowWent.length ? lowGrid.without(lowWent) : lowGrid;
			const height = lowWent.length ? heightOver(left) : floor.ground.height;
			return laid(floor.without(at(standingAt), height), left);
		}
	});
	const lowGrid = planGrid(low, (r) => r);
	const bounds = grown(ground, -OPEN_GROUND.edge);
	return laid(layFloor({ bounds, body: by.body, standing, height: heightOver(lowGrid) }), lowGrid);
}

/** A floor to get about on: the ground, or a roof (#3301, ./scoutFly). */
export interface Floor {
	/** How far a body's middle may go. */
	readonly bounds: Rect;
	/** It keeps this far off what stands on it (m). */
	readonly body: number;
	readonly standing: readonly Standing[];
	readonly height: OpenGround['height'];
}

export const openFloor = (floor: Floor): OpenGround => layFloor(floor).ground;

/** A floor that things standing on it can be taken off (#4470). */
interface LaidFloor {
	readonly ground: OpenGround;
	/** The floor as it would be made without what was at `went` in its first `standing`, and `height` high. This one is left as it is. */
	without(went: readonly number[], height: OpenGround['height']): LaidFloor;
}

/**
 * All a floor's ways are worked out from, one of each for each thing that stood on it when it
 * was first made. What has gone since keeps its place in the lists, and is in neither grid.
 */
interface Parts {
	readonly bounds: Rect;
	readonly standing: readonly Standing[];
	readonly went: ReadonlySet<number>;
	readonly wide: readonly Shape[];
	readonly hardGrid: PlanGrid<Shape>;
	readonly wideGrid: PlanGrid<Shape>;
	readonly about: readonly number[];
	readonly lumps: readonly number[];
	/** The corners of each that a way may bend at: in bounds, and in nothing else. */
	readonly bends: readonly (readonly Spot[])[];
}

function layFloor({ bounds, body, standing, height }: Floor): LaidFloor {
	const shaped = (by: number) =>
		standing.map((r) => (r.plan ? planShape(r.plan, by) : rectShape(grown(r, by))));
	const wide = shaped(body + OPEN_GROUND.clear);
	const wideGrid = planGrid(wide, shapeRect);
	const bendsOf = bendsIn(bounds, wideGrid);
	return laidFloor(
		{
			bounds,
			standing,
			went: new Set(),
			wide,
			hardGrid: planGrid(shaped(body), shapeRect),
			wideGrid,
			about: wide.flatMap(aboutOf),
			lumps: lumpsOf(wide, wideGrid),
			bends: wide.map(bendsOf)
		},
		height
	);
}

function bendsIn(bounds: Rect, wideGrid: PlanGrid<Shape>): (s: Shape) => Spot[] {
	const boundary = rectShape(bounds);
	return (s) =>
		s.corners.filter(
			(c) => inside(boundary, c) && !wideGrid.at(c.x, c.z).some((o) => inside(o, c))
		);
}

const laidFloor = (
	parts: Parts,
	height: OpenGround['height'],
	ground = floorOver(parts, height)
): LaidFloor => ({
	ground,
	without: (went, height) =>
		went.length
			? laidFloor(partsWithout(parts, went), height)
			: // Every way is as it was, and so is all that is known of them.
				laidFloor(parts, height, { ...ground, height })
});

/** `parts` less what is at `went`: only the lumps they were of, and the corners they covered, are worked out again. */
function partsWithout(parts: Parts, went: readonly number[]): Parts {
	const { wide } = parts;
	const out = new Set([...parts.went, ...went]);
	const wideGrid = parts.wideGrid.without(went);
	const lumps = [...parts.lumps];
	const broken = new Set(went.map((k) => lumps[k]!));
	const left: number[] = [];
	parts.lumps.forEach((l, k) => {
		if (!broken.has(l) || out.has(k)) return;
		left.push(k);
		lumps[k] = k;
	});
	joinUp(lumps, left, wide, wideGrid);
	const bendsOf = bendsIn(parts.bounds, wideGrid);
	const bends = [...parts.bends];
	for (const k of went) {
		bends[k] = [];
		const r = shapeRect(wide[k]!);
		wideGrid.inRect(r.x0, r.x1, r.z0, r.z1, (s, j) => (bends[j] = bendsOf(s)));
	}
	return {
		...parts,
		went: out,
		hardGrid: parts.hardGrid.without(went),
		wideGrid,
		lumps,
		bends
	};
}

function floorOver(parts: Parts, height: OpenGround['height']): OpenGround {
	const { bounds, hardGrid, wideGrid, about, lumps, went } = parts;
	const standing = went.size ? parts.standing.filter((_, k) => !went.has(k)) : parts.standing;
	const corners: Spot[] = [];
	const seen: (Int32Array | undefined)[] = [];
	const byLump = new Map<number, number[]>();
	parts.bends.forEach((of, k) => {
		for (const c of of) {
			const list = byLump.get(lumps[k]!);
			if (list) list.push(corners.length);
			else byLump.set(lumps[k]!, [corners.length]);
			corners.push(c);
		}
	});

	/** The lump the line a→b first runs into; null when it is clear. */
	const blocker = (a: Spot, b: Spot): number | null => {
		let best = Infinity;
		let bestK = Infinity;
		let hit: number | null = null;
		const x0 = Math.min(a.x, b.x);
		const x1 = Math.max(a.x, b.x);
		const z0 = Math.min(a.z, b.z);
		const z1 = Math.max(a.z, b.z);
		wideGrid.inRect(x0, x1, z0, z1, (shape, k) => {
			// Many that share its cells are still nowhere near it.
			if (misses(about, k * 4, a, b)) return;
			const t = enters(shape, a, b);
			if (t !== null && (t < best || (t === best && k < bestK))) {
				best = t;
				bestK = k;
				hit = lumps[k]!;
			}
		});
		return hit;
	};
	/** `blocker` from one corner to another, each worked out once: what stands here never moves. */
	const between = (from: number, to: number): number | null => {
		const row = (seen[from] ??= new Int32Array(corners.length).fill(UNSEEN));
		if (row[to] === UNSEEN) row[to] = blocker(corners[from]!, corners[to]!) ?? CLEAR;
		return row[to] === CLEAR ? null : row[to]!;
	};
	const bounded = (p: Spot): Spot => ({
		x: Math.min(Math.max(p.x, bounds.x0), bounds.x1),
		z: Math.min(Math.max(p.z, bounds.z0), bounds.z1)
	});
	/** Out of the shapes in `grid`, wherever that is; where there is no way out of them at all, where it was. */
	const clear = (grid: PlanGrid<Shape>, p: Spot, pad: number, reach?: Reach) => {
		const holding = (q: Spot) => grid.at(q.x, q.z).filter((s) => inside(s, q));
		return pushedOut(holding, p, pad, reach) ?? (reach && pushedOut(holding, p, pad)) ?? p;
	};
	const free = (p: Spot) => clear(wideGrid, bounded(p), 1e-3);

	const way = (from: Spot, to: Spot): Spot[] => {
		const a = free(from);
		const b = free(to);
		const lead = a.x === from.x && a.z === from.z ? [] : [a];
		if (blocker(a, b) === null) return [...lead, b];
		// A* over the corners, each one's neighbours found as it is reached: the goal, or
		// the corners in sight of the lumps in the way to it.
		const g = new Map<number, number>();
		const back = new Map<number, number>();
		// Those to try, in the order they were first met, and how long the way by each would be at the least.
		const open: number[] = [];
		const least: number[] = [];
		const done = new Set<number>();
		const START = -1;
		const GOAL = -2;
		const at = (k: number): Spot => (k === START ? a : k === GOAL ? b : corners[k]!);
		g.set(START, 0);
		open.push(START);
		least.push(apart(a, b));
		let nearest = START;
		let nearestOff = apart(a, b);
		for (let n = 0; open.length && n < OPEN_GROUND.most; n++) {
			let first = 0;
			for (let i = 1; i < open.length; i++) if (least[i]! < least[first]!) first = i;
			const best = open[first]!;
			if (best === GOAL) break;
			open.splice(first, 1);
			least.splice(first, 1);
			done.add(best);
			const here = at(best);
			const off = apart(here, b);
			if (off < nearestOff) [nearest, nearestOff] = [best, off];
			const sofar = g.get(best)!;
			const reach = (k: number) => {
				if (done.has(k)) return;
				const cost = sofar + apart(here, at(k));
				const was = g.get(k);
				if (cost >= (was ?? Infinity) - 1e-9) return;
				g.set(k, cost);
				back.set(k, best);
				const f = cost + apart(at(k), b);
				if (was === undefined) {
					open.push(k);
					least.push(f);
				} else least[open.indexOf(k)] = f;
			};
			const met = blocker(here, b);
			if (met === null) {
				reach(GOAL);
				continue;
			}
			const lumpsMet = [met];
			for (let i = 0; i < lumpsMet.length; i++)
				for (const k of byLump.get(lumpsMet[i]!) ?? []) {
					if (k === best) continue;
					const other = best === START ? blocker(here, corners[k]!) : between(best, k);
					if (other === null) reach(k);
					else if (!lumpsMet.includes(other)) lumpsMet.push(other);
				}
		}
		const out: Spot[] = [];
		let k: number | undefined = g.has(GOAL) ? GOAL : nearest;
		while (k !== undefined && k !== START) {
			out.unshift({ x: at(k).x, z: at(k).z });
			k = back.get(k);
		}
		return [...lead, ...out];
	};

	return {
		standing,
		free,
		way,
		straight: (a, b) => blocker(a, b) === null,
		out: (p, reach) => clear(hardGrid, bounded(p), 0, reach),
		height
	};
}

/** Whether `fallen` marks the exact same building ids as `down` (no allocations on hit). */
export function sameFallen(
	buildings: number,
	fallen: (building: number) => boolean,
	down: readonly number[]
): boolean {
	let n = 0;
	for (let k = 0; k < buildings; k++) {
		if (!fallen(k)) continue;
		if (down[n] !== k) return false;
		n++;
	}
	return n === down.length;
}

/** Open ground, and the town it was made of. */
export interface KeptGround {
	readonly mark: TownMark;
	readonly laid: Laid;
	readonly ground: OpenGround;
}
/** The ids of the buildings `fallen`, in order. */
export const downOf = (layout: CityLayout, fallen: (building: number) => boolean): number[] => {
	const down: number[] = [];
	for (let k = 0; k < layout.buildings.length; k++) if (fallen(k)) down.push(k);
	return down;
};
/**
 * `world`'s open ground as it stands now, as one made from nothing is. Where all that has
 * happened since `was` is that props have gone, they are taken out of that (#4470): nearly
 * always so, and to make a town's ground is milliseconds.
 */
export function groundNow(
	layout: CityLayout,
	world: World,
	fallen: (building: number) => boolean,
	by: Bulk,
	was?: KeptGround
): KeptGround {
	const mark = markOf(world, downOf(layout, fallen));
	const went = was && wentSince(world, was.mark, mark);
	const laid = went?.every(standsAlone)
		? was!.laid.without(went)
		: layGround(
				layout,
				world.boxes.filter((e) => !isGone(world, e)),
				mark.down,
				by
			);
	return { mark, laid, ground: laid.ground };
}

interface Made extends KeptGround {
	/** Which of `doorsOf` stood open. */
	readonly open: readonly boolean[];
}
/** By whose it is. */
const made = new WeakMap<Bulk, WeakMap<World, Made>>();

const garageDoors = new WeakMap<World, readonly WorldBox[]>();

/** `world`'s garage doors, found once: every foe asks for the ground every step, and a town has thousands of boxes. */
function doorsOf(world: World): readonly WorldBox[] {
	let found = garageDoors.get(world);
	if (!found) garageDoors.set(world, (found = world.boxes.filter((e) => e.garage !== undefined)));
	return found;
}

/** An open garage door is parked under the ground. */
const isOpen = (door: WorldBox) => door.box.center.y < 0;

/** `world`'s open ground as it stands now: made again only when a building comes down, a prop goes or a garage opens. */
export function openGroundOf(
	layout: CityLayout,
	world: World,
	fallen: (building: number) => boolean = () => false,
	/** Whose (one kept object each): a Scout's, or a bigger one's (#4289). */
	by: Bulk = OPEN_GROUND
): OpenGround {
	const gone = world.gone?.size ?? 0;
	const doors = doorsOf(world);
	let mine = made.get(by);
	if (!mine) made.set(by, (mine = new WeakMap()));
	const kept = mine.get(world);
	if (
		kept &&
		kept.mark.gone.size === gone &&
		doors.every((d, k) => isOpen(d) === kept.open[k]) &&
		sameFallen(layout.buildings.length, fallen, kept.mark.down)
	)
		return kept.ground;
	const now = groundNow(layout, world, fallen, by, kept);
	mine.set(world, { ...now, open: doors.map(isOpen) });
	return now.ground;
}

/** `spot` at the height it stands at there. */
export const onGround = (ground: OpenGround, { x, z }: Spot): Vec3 => ({
	x,
	y: ground.height(x, z),
	z
});
