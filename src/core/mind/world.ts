/**
 * The world as the learned enemies' senses read it (#627): what is solid,
 * and what things are. Never what to do with them: there are no behaviour
 * tags here, only a category each thing can be seen as.
 *
 * Built once from a city layout, the same in the game and in the headless
 * training sim (tools/mind), so a mind trained in one reads the other the
 * same way. Buildings are their parts' boxes (a cylinder or a wedge as the
 * box round it: the tracer's simplification). Cars, trees and Miss Macross's
 * billboard are upright columns. The pilot and the Veritech are added each
 * look, as `actors`.
 *
 * Engine-free and deterministic.
 */
import { missMacross } from '../city/billboard';
import { plantedTrees, standingCars } from '../city/dressing';
import { CITY, type CityLayout } from '../city/layout';
import { closedEdges } from '../city/ways';
import { HULL_WALLS, hullDepth, type Hull } from '../city/hull';
import { mouthFootprints, TUNNEL, type Tunnel } from '../city/tunnel';
import { decksClear, type Decks } from '../city/decks';
import { localeOf } from '../world/locale';
import { cityDecks } from '../world/structure';
import { acrossWindows, glazingOf, holds, intoWindow, type Glazed } from '../city/windowSight';

/**
 * What a thing can be seen as. The issue's list (#627) also has roof, truck,
 * scorch and wreck: the tracer leaves them out (a van is a car, a roof is a
 * building, scorches and wrecks are not in the core's static world yet).
 */
export const CATEGORIES = ['building', 'car', 'tree', 'billboard', 'pilot', 'veritech'] as const;
export type Category = (typeof CATEGORIES)[number];

export interface Solid {
	readonly x0: number;
	readonly x1: number;
	readonly z0: number;
	readonly z1: number;
	readonly y0: number;
	readonly y1: number;
	/** A slanted roof (#793): its top falls by `drop` to the `side` edge (core/city/layout Slope). */
	readonly slope?: { readonly side: 'x0' | 'x1' | 'z0' | 'z1'; readonly drop: number };
}

/**
 * A solid's top over (x, z), clamped to its rect: y1, less the slant under a
 * slanted roof (#793), as core/city/stairFrame wallTopAt reads a part's.
 */
export function topAt(s: Solid, x: number, z: number): number {
	const sl = s.slope;
	if (!sl) return s.y1;
	const k = (v: number) => Math.min(Math.max(v, 0), 1);
	const t =
		sl.side === 'x0'
			? k((s.x1 - x) / (s.x1 - s.x0))
			: sl.side === 'x1'
				? k((x - s.x0) / (s.x1 - s.x0))
				: sl.side === 'z0'
					? k((s.z1 - z) / (s.z1 - s.z0))
					: k((z - s.z0) / (s.z1 - s.z0));
	return s.y1 - sl.drop * t;
}

/**
 * Whether the line a + t (dx, dy, dz), over [t0, t1] where it is within the
 * solid's rect, passes inside it: above its floor and under its top. Under a
 * slanted roof (#793) the top is the slant, so a line through the air over it
 * passes. Both bounds are linear in t across the rect, so it is two spans met.
 */
function inside(
	s: Solid,
	ax: number,
	ay: number,
	az: number,
	dx: number,
	dy: number,
	dz: number,
	t0: number,
	t1: number
): boolean {
	const h0 = ay + dy * t0;
	const h1 = ay + dy * t1;
	if (!s.slope) return Math.min(h0, h1) < s.y1 && Math.max(h0, h1) > s.y0;
	// g(t) > 0 on both: top - h and h - y0, each linear from its value at t0 to t1.
	let lo = 0,
		hi = 1;
	const keep = (g0: number, g1: number) => {
		if (g0 <= 0 && g1 <= 0) hi = -1;
		else if (g0 < 0) lo = Math.max(lo, g0 / (g0 - g1));
		else if (g1 < 0) hi = Math.min(hi, g0 / (g0 - g1));
	};
	keep(topAt(s, ax + dx * t0, az + dz * t0) - h0, topAt(s, ax + dx * t1, az + dz * t1) - h1);
	keep(h0 - s.y0, h1 - s.y0);
	return hi > lo;
}

/** An upright thing: its foot, its height, its radius and what it is. */
export interface Thing {
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly height: number;
	readonly radius: number;
	readonly category: Category;
	/** Its index in `things`, for a car's alarm (once each). */
	readonly id: number;
}

export interface MindWorld {
	readonly solids: readonly Solid[];
	readonly things: readonly Thing[];
	readonly bounds: {
		readonly x0: number;
		readonly x1: number;
		readonly z0: number;
		readonly z1: number;
	};
	/** Solids and things by `CELL` m cell. */
	readonly solidCells: ReadonlyMap<number, readonly number[]>;
	readonly thingCells: ReadonlyMap<number, readonly number[]>;
	/** The street grid's intersections, for the sim's scripted movers and spawns. */
	readonly xs: readonly number[];
	readonly zs: readonly number[];
	/** The runs of street a superblock built over (#664, city/ways closedEdges). */
	readonly closed: ReadonlySet<number>;
	/**
	 * Each solid's part as its eyes read its windows (#731, city/windowSight),
	 * beside `solids`; absent with `?windowsight=off`, and every building a
	 * solid box to sight.
	 */
	readonly glazing?: readonly Glazed[];
	/**
	 * The decks over the street (#934, city/decks): they hide a line from
	 * either side, never floors to walk or rays to sense. Absent: none.
	 */
	readonly decks?: Decks;
	/** Scratch stamps, so a ray visits each solid once without a Set. */
	readonly stamp: Uint32Array;
	stampNow: number;
}

export const CELL = 32;
const key = (cx: number, cz: number) => (cx + 2048) * 4096 + (cz + 2048);
const cellOf = (v: number) => Math.floor(v / CELL);

function index<T>(
	list: readonly T[],
	span: (t: T) => [number, number, number, number]
): Map<number, number[]> {
	const cells = new Map<number, number[]>();
	list.forEach((t, k) => {
		const [x0, x1, z0, z1] = span(t);
		for (let cx = cellOf(x0); cx <= cellOf(x1); cx++)
			for (let cz = cellOf(z0); cz <= cellOf(z1); cz++) {
				const at = key(cx, cz);
				const l = cells.get(at);
				if (l) l.push(k);
				else cells.set(at, [k]);
			}
	});
	return cells;
}

export function mindWorld(layout: CityLayout, windows = true): MindWorld {
	const solids: Solid[] = [];
	for (const b of layout.buildings)
		for (const p of b.parts)
			solids.push({
				x0: p.x0,
				x1: p.x1,
				z0: p.z0,
				z1: p.z1,
				y0: p.y0,
				y1: p.y1,
				...(p.shape === 'wedge' && p.slope
					? { slope: { side: p.slope.side, drop: p.slope.drop } }
					: {})
			});
	// The hull's corners and bulges (#672), as upright slices along x, each as deep as the face is shallowest across it.
	if (layout.hull) solids.push(...hullSolids(layout.hull));
	// The tunnel (#671): the Regult does not fit, so each mouth is a block it walks round
	// and waits at, and the street's slab over the rest hides what is under it.
	if (layout.tunnel) solids.push(...tunnelMindSolids(layout.tunnel));
	const things: Thing[] = [];
	const add = (t: Omit<Thing, 'id'>) => things.push({ ...t, id: things.length });
	for (const c of standingCars(layout))
		add({ x: c.x, y: c.y, z: c.z, height: 1.6, radius: 2.5, category: 'car' });
	for (const p of layout.props)
		if (p.kind === 'tree')
			add({ x: p.x, y: p.y, z: p.z, height: 8 * p.size, radius: 3, category: 'tree' });
	for (const t of plantedTrees(layout))
		add({ x: t.x, y: t.y, z: t.z, height: 8, radius: 3, category: 'tree' });
	const board = missMacross(layout).billboard;
	if (board)
		add({
			x: board.x,
			y: board.y,
			z: board.z,
			height: board.height + 3,
			radius: board.width / 2,
			category: 'billboard'
		});
	const { ground } = localeOf(layout);
	const xs = layout.streets
		.filter((s) => s.axis === 'z')
		.map((s) => s.at)
		.sort((a, b) => a - b);
	const zs = layout.streets
		.filter((s) => s.axis === 'x')
		.map((s) => s.at)
		.sort((a, b) => a - b);
	return {
		solids,
		things,
		bounds: { x0: ground.x0 + 10, x1: ground.x1 - 10, z0: ground.z0 + 10, z1: ground.z1 - 10 },
		solidCells: index(solids, (s) => [s.x0, s.x1, s.z0, s.z1]),
		thingCells: index(things, (t) => [
			t.x - t.radius,
			t.x + t.radius,
			t.z - t.radius,
			t.z + t.radius
		]),
		xs,
		zs,
		closed: closedEdges(layout, xs, zs),
		...(windows ? { glazing: glazingOf(layout).flat() } : {}),
		decks: cityDecks(layout),
		stamp: new Uint32Array(solids.length),
		stampNow: 0
	};
}

/**
 * The tunnel (#671) as the Regult meets it: each mouth with its parapets a
 * block from the tunnel's road to over its knees (`blocked` steps over less
 * than 1.5 m), and the covered stretch's roof, which no line of sight from the
 * street passes and no walk meets (its top is the street).
 */
export function tunnelMindSolids(t: Tunnel): Solid[] {
	const [w, e] = t.mouths;
	return [
		...mouthFootprints(t).map((r) => ({ ...r, y0: t.road, y1: 2 })),
		{ x0: w.portal, x1: e.portal, z0: t.z0, z1: t.z1, y0: -TUNNEL.roof, y1: 0 }
	];
}

/**
 * The hull (#672) as solids the Regult cannot walk into or see through:
 * slices along x, narrow where the face is steep, each from behind the wall
 * to the face at its shallowest across the slice, floor to ceiling.
 */
export function hullSolids(hull: Hull): Solid[] {
	const out: Solid[] = [];
	for (const wall of HULL_WALLS) {
		let x: number = CITY.x0;
		const end: number = CITY.x1;
		while (x < end) {
			let x1 = Math.min(end, x + 8);
			// Narrower where it is steep: no more than 3 m of depth lost across a slice.
			while (x1 - x > 0.5 && Math.abs(hullDepth(hull, wall, x1) - hullDepth(hull, wall, x)) > 3)
				x1 = x + (x1 - x) / 2;
			const d = Math.min(hullDepth(hull, wall, x), hullDepth(hull, wall, x1));
			if (d > 0.5) {
				const [z0, z1] =
					wall === 'south' ? [CITY.z0 - 10, CITY.z0 + d] : [CITY.z1 - d, CITY.z1 + 10];
				out.push({ x0: x, x1, z0, z1, y0: 0, y1: CITY.ceiling });
			}
			x = x1;
		}
	}
	return out;
}

function nextStamp(w: MindWorld): number {
	w.stampNow = (w.stampNow + 1) >>> 0;
	if (w.stampNow === 0) {
		w.stamp.fill(0);
		w.stampNow = 1;
	}
	return w.stampNow;
}

/** The highest surface at (x, z) no higher than `feet` + a step: a roof, or the street (0). */
export function groundAt(w: MindWorld, x: number, z: number, feet: number): number {
	let g = 0;
	for (const k of w.solidCells.get(key(cellOf(x), cellOf(z))) ?? []) {
		const s = w.solids[k]!;
		if (x < s.x0 || x > s.x1 || z < s.z0 || z > s.z1) continue;
		const top = topAt(s, x, z);
		if (top <= feet + 0.5 && top > g) g = top;
	}
	return g;
}

/** Whether a body `radius` round (x, z), from `feet` to `top`, overlaps anything solid it cannot step onto. */
export function blocked(
	w: MindWorld,
	x: number,
	z: number,
	feet: number,
	top: number,
	radius: number
): boolean {
	const b = w.bounds;
	if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) return true;
	for (let cx = cellOf(x - radius); cx <= cellOf(x + radius); cx++)
		for (let cz = cellOf(z - radius); cz <= cellOf(z + radius); cz++)
			for (const k of w.solidCells.get(key(cx, cz)) ?? []) {
				const s = w.solids[k]!;
				if (s.y1 <= feet + 1.5 || s.y0 >= top) continue;
				if (s.slope && topAt(s, x, z) <= feet + 1.5) continue;
				const dx = Math.max(s.x0 - x, 0, x - s.x1);
				const dz = Math.max(s.z0 - z, 0, z - s.z1);
				if (dx * dx + dz * dz < radius * radius) return true;
			}
	return false;
}

/** Where a 2D ray (ox, oz) + t (dx, dz), t >= 0, enters a rect: t, or Infinity. */
function slab(
	s: Solid,
	ox: number,
	oz: number,
	dx: number,
	dz: number
): { t0: number; t1: number } | null {
	let t0 = -Infinity;
	let t1 = Infinity;
	if (Math.abs(dx) < 1e-12) {
		if (ox < s.x0 || ox > s.x1) return null;
	} else {
		const a = (s.x0 - ox) / dx;
		const b = (s.x1 - ox) / dx;
		t0 = Math.max(t0, Math.min(a, b));
		t1 = Math.min(t1, Math.max(a, b));
	}
	if (Math.abs(dz) < 1e-12) {
		if (oz < s.z0 || oz > s.z1) return null;
	} else {
		const a = (s.z0 - oz) / dz;
		const b = (s.z1 - oz) / dz;
		t0 = Math.max(t0, Math.min(a, b));
		t1 = Math.min(t1, Math.max(a, b));
	}
	return t0 <= t1 && t1 >= 0 ? { t0, t1 } : null;
}

/**
 * A level ray at height `y` from (x, z) along the unit (dx, dz): the distance
 * to the first solid it meets, or Infinity inside `range`.
 */
export function castLevel(
	w: MindWorld,
	x: number,
	y: number,
	z: number,
	dx: number,
	dz: number,
	range: number
): number {
	const stamp = nextStamp(w);
	let best = Infinity;
	const step = CELL / 2;
	for (let f = 0; f <= range + step && f < best + CELL; f += step) {
		const cx = cellOf(x + dx * f);
		const cz = cellOf(z + dz * f);
		for (const k of w.solidCells.get(key(cx, cz)) ?? []) {
			if (w.stamp[k] === stamp) continue;
			w.stamp[k] = stamp;
			const s = w.solids[k]!;
			if (y < s.y0 || y > s.y1) continue;
			const hit = slab(s, x, z, dx, dz);
			if (hit) {
				let t = Math.max(0, hit.t0);
				// Under a slanted roof (#793): where the level ray goes under the slant, if it does.
				if (s.slope) {
					const g0 = topAt(s, x + dx * t, z + dz * t) - y;
					const g1 = topAt(s, x + dx * hit.t1, z + dz * hit.t1) - y;
					if (g0 < 0 && g1 < 0) continue;
					if (g0 < 0) t += ((hit.t1 - t) * g0) / (g0 - g1);
				}
				if (t < best) best = t;
			}
		}
	}
	return best <= range ? best : Infinity;
}

/** Whether a deck (#934) stands on the line from a to b, short of b by half a metre. */
function deckOn(
	w: MindWorld,
	ax: number,
	ay: number,
	az: number,
	bx: number,
	by: number,
	bz: number
): boolean {
	return !!w.decks && !decksClear(w.decks, { x: ax, y: ay, z: az }, { x: bx, y: by, z: bz }, 0.5);
}

/** Whether the straight line from a to b passes through nothing solid, building or deck (#934). */
export function clearLine(
	w: MindWorld,
	ax: number,
	ay: number,
	az: number,
	bx: number,
	by: number,
	bz: number
): boolean {
	if (deckOn(w, ax, ay, az, bx, by, bz)) return false;
	const dx = bx - ax;
	const dz = bz - az;
	const dy = by - ay;
	const len = Math.hypot(dx, dz);
	const stamp = nextStamp(w);
	const step = CELL / 2;
	const n = Math.max(1, Math.ceil(len / step));
	for (let i = 0; i <= n; i++) {
		const f = i / n;
		const cx = cellOf(ax + dx * f);
		const cz = cellOf(az + dz * f);
		for (const k of w.solidCells.get(key(cx, cz)) ?? []) {
			if (w.stamp[k] === stamp) continue;
			w.stamp[k] = stamp;
			const s = w.solids[k]!;
			const hit = slab(s, ax, az, dx, dz);
			if (!hit) continue;
			const t0 = Math.max(0, hit.t0);
			const t1 = Math.min(1, hit.t1);
			if (t0 > t1) continue;
			if (inside(s, ax, ay, az, dx, dy, dz, t0, t1)) return false;
		}
	}
	return true;
}

/**
 * What its eyes make of the line from a to b (#731, #2353): 0 blocked, 1
 * clear, 2 through glass: in at a window of the building b stands in, or
 * across a building and out the far side. `clearLine`, but a part b is inside
 * lets the line in where it is glazed, on b's storey, never through its roof
 * or a floor; and a part b is not inside lets it across when it goes in one
 * window and out another on one storey (city/windowSight `acrossWindows`).
 * Rounds (`onTarget`) keep `clearLine`. Without the world's glazing
 * (`?windowsight=off`) it is `clearLine`.
 */
export function sightLine(
	w: MindWorld,
	ax: number,
	ay: number,
	az: number,
	bx: number,
	by: number,
	bz: number
): 0 | 1 | 2 {
	const glazing = w.glazing;
	if (!glazing) return clearLine(w, ax, ay, az, bx, by, bz) ? 1 : 0;
	// The part b stands in, if any: looked up once, so every other line costs what it did.
	let home = -1;
	for (const k of w.solidCells.get(key(cellOf(bx), cellOf(bz))) ?? []) {
		const g = glazing[k];
		if (g && holds(g, bx, by, bz)) home = k;
	}
	if (deckOn(w, ax, ay, az, bx, by, bz)) return 0;
	const dx = bx - ax;
	const dz = bz - az;
	const dy = by - ay;
	const len = Math.hypot(dx, dz);
	const stamp = nextStamp(w);
	const step = CELL / 2;
	const n = Math.max(1, Math.ceil(len / step));
	let through = false;
	const solid = (x: number, y: number, z: number) =>
		(w.solidCells.get(key(cellOf(x), cellOf(z))) ?? []).some((j) => {
			const g = glazing[j];
			return g ? holds(g, x, y, z) : false;
		});
	for (let i = 0; i <= n; i++) {
		const f = i / n;
		const cx = cellOf(ax + dx * f);
		const cz = cellOf(az + dz * f);
		for (const k of w.solidCells.get(key(cx, cz)) ?? []) {
			if (w.stamp[k] === stamp) continue;
			w.stamp[k] = stamp;
			const s = w.solids[k]!;
			if (k === home) {
				if (!intoWindow(glazing[k]!, ax, ay, az, bx, by, bz)) return 0;
				through = true;
				continue;
			}
			const hit = slab(s, ax, az, dx, dz);
			if (!hit) continue;
			const t0 = Math.max(0, hit.t0);
			const t1 = Math.min(1, hit.t1);
			if (t0 > t1) continue;
			if (!inside(s, ax, ay, az, dx, dy, dz, t0, t1)) continue;
			// Across it through glass (#2353), with no other part just past either side.
			const g = glazing[k];
			if (!g || !acrossWindows(g, ax, ay, az, bx, by, bz, solid)) return 0;
			through = true;
		}
	}
	return through ? 2 : 1;
}

/** Every thing within `range` of (x, z), by its cell: each may come more than once. */
export function thingsNear(
	w: MindWorld,
	x: number,
	z: number,
	range: number,
	visit: (t: Thing) => void
): void {
	for (let cx = cellOf(x - range); cx <= cellOf(x + range); cx++)
		for (let cz = cellOf(z - range); cz <= cellOf(z + range); cz++)
			for (const k of w.thingCells.get(key(cx, cz)) ?? []) visit(w.things[k]!);
}
