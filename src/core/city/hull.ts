/**
 * The SDF-1's hull at Macross City's edges (#672). David, 2026-12-10, on the
 * streets dead-ending or curving where the city meets the ship's hull: "The
 * curved street sounds good." The city was rebuilt inside a ship, and its edges
 * show it: the hold's corners are rounded, and here and there a great curved
 * housing of the ship's structure bulges in from a long wall. The perimeter
 * street sweeps round the corners and bends round the bulges; the streets that
 * would run into them end in a T against it.
 *
 * The hull is a depth profile along each long wall: how far in from the wall's
 * plane its face stands at x. Rounded corners at the -x end wall and at the
 * window wall's frame (the glass itself stays straight; the corners hide its
 * ends), and two or three bulges a wall, each a plateau with cosine shoulders,
 * gentle enough that a 30 m road bends round its feet. Everything behind the
 * face is the ship: closed (core/city/ways closedAt), solid (core/city/biome),
 * drawn floor to ceiling (render/city/build).
 *
 * The perimeter street round a corner or a bulge is a `Way` of kind `hull`
 * (core/city/ways): the face offset by half its width, joined to the grid's
 * perimeter street at each end. Lots and paving stand back from its kerb by
 * the dilation of the face (`kerbAt`): every point within a road's width of
 * the hull is road.
 *
 * Engine-free and seeded from its own stream: with `?hulledge=off` the city is
 * the straight-walled one of before, the same seed the same blocks. Every
 * shape here is a guess, not yet seen by David (Taste.md, silhouettes).
 */
import { seeded } from '../breach/random';
import {
	CITY,
	WINDOW_DEPTH,
	hitsSpan,
	type Highway,
	type Rect,
	type Street,
	type Way
} from './layout';
import { hitsWay, onWay, pointAt, segments, wayLength, type XZ } from './ways';

/** Guesses, not yet seen by David (Taste.md: silhouettes). */
export const HULL_EDGE = {
	/** The corners' radius, where the long walls meet the end walls. */
	corner: 150,
	/** A corner the highway leaves beside is rounded less, down to this, so its deck clears it (#243). */
	minCorner: 60,
	/** Bulges a long wall: two or three. */
	bulges: [2, 3] as const,
	/** How far a bulge's face pushes in from its wall, at its plateau. */
	depth: [60, 120] as const,
	/** Half its plateau's length. */
	top: [20, 80] as const,
	/** Each shoulder's length, from the wall to the plateau, past its least (`rampFor`) by up to this. */
	rampSpread: 50,
	/** A bulge keeps this far from the -x end wall, and from the esplanade, its kerb and all. */
	fromEnd: 330,
	fromEsplanade: 100,
	/** Flat wall kept between two bulges' feet. */
	gap: 80,
	/** The perimeter street's width (layout PERIMETER), and the sidewalk the lots stand behind. */
	road: 30,
	sidewalk: 6,
	/** How far a hull way runs on along the grid's perimeter street past where the hull leaves it. */
	lead: 30
} as const;

/**
 * A shoulder's least length for a bulge `depth` deep: its feet, where the road
 * bends back to the wall, curve no tighter than about 40 m, so the road's far
 * kerb and the sidewalk behind it stay a smooth line.
 */
export const rampFor = (depth: number) => Math.max(120, Math.sqrt(220 * depth));

export type HullWall = 'south' | 'north';
export const HULL_WALLS: readonly HullWall[] = ['south', 'north'];

/** A bulge of hull structure in from a long wall: a plateau `2 * top` long, a shoulder `ramp` long each side. */
export interface Bulge {
	readonly wall: HullWall;
	/** Its middle, along x. */
	readonly x: number;
	readonly top: number;
	readonly ramp: number;
	readonly depth: number;
}

export interface Hull {
	/** The corners' radii: at the -x end wall, by long wall, and at the window wall's end (both). */
	readonly corners: { readonly south: number; readonly north: number; readonly window: number };
	readonly bulges: readonly Bulge[];
}

/** Where the window wall's frame faces the hold: its corners are rounded to it. */
const windowFace = () => CITY.x1 - WINDOW_DEPTH;

const cornerDepth = (r: number, s: number) =>
	r > 0 && s < r ? r - Math.sqrt(Math.max(0, r * r - (r - Math.max(0, s)) ** 2)) : 0;

/** A bulge's face's depth off its wall at x. */
export function bulgeDepth(b: Bulge, x: number): number {
	const s = Math.abs(x - b.x);
	if (s <= b.top) return b.depth;
	if (s >= b.top + b.ramp) return 0;
	return (b.depth * (1 + Math.cos((Math.PI * (s - b.top)) / b.ramp))) / 2;
}

/**
 * How far the hull's face stands in from long wall `wall` at x: 0 where the
 * wall is flat. `road` leaves out the window wall's rounded corners, which no
 * street runs round (the esplanade is paving to the glass).
 */
export function hullDepth(h: Hull, wall: HullWall, x: number, road = false): number {
	let d = cornerDepth(h.corners[wall], x - CITY.x0);
	if (!road) d = Math.max(d, cornerDepth(h.corners.window, windowFace() - x));
	for (const b of h.bulges) if (b.wall === wall) d = Math.max(d, bulgeDepth(b, x));
	return d;
}

/** How far (x, z) stands in from long wall `wall`. */
export const wallDepth = (wall: HullWall, z: number) =>
	wall === 'south' ? z - CITY.z0 : CITY.z1 - z;
/** The z `depth` in from long wall `wall`. */
export const depthZ = (wall: HullWall, depth: number) =>
	wall === 'south' ? CITY.z0 + depth : CITY.z1 - depth;

/** Is (x, z) inside the hull, its face grown by `pad` (negative shrinks it)? Flat wall is no hull. */
export function inHull(h: Hull, x: number, z: number, pad = 0): boolean {
	for (const wall of HULL_WALLS) {
		const d = hullDepth(h, wall, x);
		if (d > 0 && wallDepth(wall, z) < d + pad) return true;
	}
	return false;
}

const STEP = 0.5;
const tables = new WeakMap<Hull, Readonly<Record<HullWall, Map<number, Float64Array>>>>();

/** The road profile dilated by r, every STEP m from the -x end wall to the window's frame. */
function kerbTable(h: Hull, wall: HullWall, r: number): Float64Array {
	let walls = tables.get(h);
	if (!walls) tables.set(h, (walls = { south: new Map(), north: new Map() }));
	const got = walls[wall].get(r);
	if (got) return got;
	const n = Math.ceil((windowFace() - CITY.x0) / STEP) + 1;
	const out = new Float64Array(n).fill(r);
	const reach = Math.floor(r / STEP);
	for (let i = 0; i < n; i++) {
		const d = hullDepth(h, wall, CITY.x0 + i * STEP, true);
		if (d <= 0) continue;
		for (let k = -reach; k <= reach; k++) {
			const j = i + k;
			if (j < 0 || j >= n) continue;
			const v = d + Math.sqrt(Math.max(0, r * r - (k * STEP) ** 2));
			if (v > out[j]!) out[j] = v;
		}
	}
	walls[wall].set(r, out);
	return out;
}

/**
 * How deep in from long wall `wall`, at x, everything within `r` of the hull
 * reaches: its road's far kerb for r = the road's width. `r` (the plain
 * perimeter street's) where no corner or bulge is within reach.
 */
export function kerbAt(h: Hull, wall: HullWall, x: number, r: number = HULL_EDGE.road): number {
	const t = kerbTable(h, wall, r);
	const f = (x - CITY.x0) / STEP;
	if (f <= 0) return t[0]!;
	if (f >= t.length - 1) return t[t.length - 1]!;
	const i = Math.floor(f);
	return t[i]! + (t[i + 1]! - t[i]!) * (f - i);
}

/** Is a corner or a bulge within `r` of x along long wall `wall`: does the hull bend the street there? */
export const bends = (h: Hull, wall: HullWall, x: number, r: number = HULL_EDGE.road) =>
	kerbAt(h, wall, x, r) > r + 1e-6;

/**
 * How deep in from `wall` nothing of the city's may stand at x, `r` from the
 * hull: the bent road's far kerb (r its width), or for a lot, that and its
 * sidewalk; and behind the window wall's rounded corners, which no road runs round.
 */
export function clearDepth(h: Hull, wall: HullWall, x: number, r: number): number {
	const k = bends(h, wall, x, r) ? kerbAt(h, wall, x, r) : 0;
	const d = hullDepth(h, wall, x);
	return Math.max(k, d > 0 ? d + Math.max(0, r - HULL_EDGE.road) : 0);
}

/**
 * Is (x, z) the hull or its bent road, `pad` more: the hull, or within a road's
 * width of it where it bends the perimeter street. The plain perimeter street
 * along a flat wall is not.
 */
export function inBand(h: Hull, x: number, z: number, pad = 0): boolean {
	if (inHull(h, x, z, pad)) return true;
	for (const wall of HULL_WALLS)
		if (bends(h, wall, x) && wallDepth(wall, z) < kerbAt(h, wall, x) + pad) return true;
	return false;
}

/** The most of `f` over [a, b], sampled every metre and at both ends. */
function most(a: number, b: number, f: (x: number) => number): number {
	let m = Math.max(f(a), f(b));
	for (let x = Math.ceil(a); x < b; x++) m = Math.max(m, f(x));
	return m;
}

/** Does rectangle `r` reach into the hull itself (not its road)? */
export function hullOverlaps(h: Hull, r: Rect): boolean {
	return HULL_WALLS.some((wall) => {
		const near = wall === 'south' ? r.z0 - CITY.z0 : CITY.z1 - r.z1;
		return most(r.x0, r.x1, (x) => hullDepth(h, wall, x)) > Math.max(near, 0) + 1e-6;
	});
}

type Side = 'x0' | 'x1' | 'z0' | 'z1';

/**
 * What becomes of a lot by the hull: kept as it was; cut back to stand behind
 * the bent road's sidewalk, along z (it steps back with the curve, lot by lot)
 * or along x where that keeps more of it, its cut side facing the hull; or
 * left open (null) when what is left is under `min` m either way.
 */
export function hullCut(
	h: Hull,
	lot: Rect,
	min = 20,
	extra = 0
): 'keep' | { lot: Rect; side: Side } | null {
	// A metre more, and `extra`: the bent road is drawn in straight pieces, whose
	// corners stand a little past the curve.
	const r = HULL_EDGE.road + HULL_EDGE.sidewalk + 1 + extra;
	const nearS = lot.z0 - CITY.z0,
		nearN = CITY.z1 - lot.z1;
	const needAt = (wall: HullWall) => (x: number) => clearDepth(h, wall, x, r);
	const needS = most(lot.x0, lot.x1, needAt('south')),
		needN = most(lot.x0, lot.x1, needAt('north'));
	if (needS <= nearS + 1e-6 && needN <= nearN + 1e-6) return 'keep';
	const options: { lot: Rect; side: Side }[] = [];
	options.push({
		lot: {
			...lot,
			z0: Math.max(lot.z0, CITY.z0 + needS),
			z1: Math.min(lot.z1, CITY.z1 - needN)
		},
		side: needS > nearS ? 'z0' : 'z1'
	});
	// Along x: keep the end of it that stands clear, to the first metre that does not.
	// Clear by a few metres more along x: the bent road's ends run on past where the hull leaves the wall.
	const clear = (x: number) =>
		clearDepth(h, 'south', x, r + 4) <= nearS + 1e-6 &&
		clearDepth(h, 'north', x, r + 4) <= nearN + 1e-6;
	let a = lot.x0;
	while (a < lot.x1 && clear(a)) a += STEP;
	if (a > lot.x0 + STEP) options.push({ lot: { ...lot, x1: a - STEP }, side: 'x1' });
	let b = lot.x1;
	while (b > lot.x0 && clear(b)) b -= STEP;
	if (b < lot.x1 - STEP) options.push({ lot: { ...lot, x0: b + STEP }, side: 'x0' });
	const good = options.filter((o) => o.lot.x1 - o.lot.x0 >= min && o.lot.z1 - o.lot.z0 >= min);
	if (!good.length) return null;
	return good.reduce((p, q) =>
		(q.lot.x1 - q.lot.x0) * (q.lot.z1 - q.lot.z0) > (p.lot.x1 - p.lot.x0) * (p.lot.z1 - p.lot.z0)
			? q
			: p
	);
}

/** The strips paving is cut into along a bent kerb, about this wide. */
const PAVE = 6;

/**
 * The paving of rectangle `r` cut back to the hull's bent road (its kerb) and
 * off the hull: null if the hull is nowhere near it, else convex pieces (none
 * if it is all road or hull). Strips along x, merged wherever the pieces stay
 * convex, so a gentle curve costs few.
 */
export function hullPaving(h: Hull, r: Rect): XZ[][] | null {
	const road = HULL_EDGE.road;
	const lo = (x: number) =>
		Math.min(r.z1, Math.max(r.z0, CITY.z0 + clearDepth(h, 'south', x, road)));
	const hi = (x: number) =>
		Math.max(r.z0, Math.min(r.z1, CITY.z1 - clearDepth(h, 'north', x, road)));
	const xs: number[] = [r.x0];
	const n = Math.max(1, Math.ceil((r.x1 - r.x0) / PAVE));
	for (let k = 1; k < n; k++) xs.push(r.x0 + ((r.x1 - r.x0) * k) / n);
	xs.push(r.x1);
	const bottom = xs.map(lo),
		top = xs.map(hi);
	let touched = false;
	for (let x = Math.ceil(r.x0); x <= r.x1 && !touched; x++)
		touched = lo(x) > r.z0 + 1e-6 || hi(x) < r.z1 - 1e-6;
	if (!touched && bottom.every((b) => b <= r.z0 + 1e-6) && top.every((t) => t >= r.z1 - 1e-6))
		return null;
	const out: XZ[][] = [];
	// A run of strips [i0, i1]: convex while the bottom's slope never falls and the top's never rises.
	let i0 = 0;
	const flush = (i1: number) => {
		if (i1 <= i0) return;
		const poly: XZ[] = [];
		for (let i = i0; i <= i1; i++) poly.push([xs[i]!, bottom[i]!]);
		for (let i = i1; i >= i0; i--) poly.push([xs[i]!, top[i]!]);
		// Drop repeated corners (a strip closed to a point at one end).
		const clean = poly.filter((p, k) => {
			const q = poly[(k + 1) % poly.length]!;
			return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-4;
		});
		if (clean.length >= 3) out.push(clean);
	};
	const slope = (v: readonly number[], i: number) => (v[i + 1]! - v[i]!) / (xs[i + 1]! - xs[i]!);
	for (let i = 0; i + 1 < xs.length; i++) {
		const open = top[i]! - bottom[i]! > 0.05,
			openNext = top[i + 1]! - bottom[i + 1]! > 0.05;
		if (!open && !openNext) {
			flush(i);
			i0 = i + 1;
			continue;
		}
		if (i > i0) {
			const bends =
				slope(bottom, i) < slope(bottom, i - 1) - 1e-6 || slope(top, i) > slope(top, i - 1) + 1e-6;
			if (bends || !open) {
				flush(i);
				i0 = i;
			}
		}
	}
	flush(xs.length - 1);
	return out;
}

/**
 * Where along grid street `s` the hull or its bent road stands (`ways`, the
 * layout's: the hull's among them), as [from, to] stretches along it (`pad`
 * more each end): its paint stops there, at the T.
 */
export function hullGaps(
	h: Hull,
	s: Street,
	ways: readonly Way[] = [],
	pad = 2
): [number, number][] {
	const out: [number, number][] = [];
	let start: number | null = null;
	// Each bent road with its box on plan: onWay is false past its ends, so a point
	// outside the box (half its width out) is off it, without the dear lookup.
	const bent = ways
		.filter((w) => w.kind === 'hull')
		.map((w) => {
			const r = w.width / 2 + 1e-6;
			const xs = segments(w).flatMap((g) => [g.ax, g.bx]),
				zs = segments(w).flatMap((g) => [g.az, g.bz]);
			return {
				w,
				x0: Math.min(...xs) - r,
				x1: Math.max(...xs) + r,
				z0: Math.min(...zs) - r,
				z1: Math.max(...zs) + r
			};
		});
	const onBent = (x: number, z: number) =>
		bent.some((b) => x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1 && onWay(b.w, x, z));
	for (let a = s.from; a <= s.to + 1e-9; a += 2) {
		// Across the whole street: where the hull meets it at a slant, one kerb reaches it first.
		const bad = [-s.width / 2, 0, s.width / 2].some((o) => {
			const x = s.axis === 'x' ? a : s.at + o,
				z = s.axis === 'x' ? s.at + o : a;
			// In the hull or its bent road, or on the bent road's ends where they run on along this street.
			return inBand(h, x, z) || onBent(x, z);
		});
		if (bad && start === null) start = a;
		if (!bad && start !== null) {
			out.push([start - pad, a - 2 + pad]);
			start = null;
		}
	}
	if (start !== null) out.push([start - pad, s.to + pad]);
	return out;
}

/** The face along a long wall, from the -x end wall to the window's frame, on plan: (x, depth) points. */
function profile(h: Hull, wall: HullWall): [number, number][] {
	const pts: [number, number][] = [];
	const N = 16,
		M = 12;
	const R = h.corners[wall];
	if (R > 0)
		for (let k = 0; k <= N; k++) {
			const t = ((Math.PI / 2) * k) / N;
			pts.push([CITY.x0 + R * (1 - Math.cos(t)), R * (1 - Math.sin(t))]);
		}
	else pts.push([CITY.x0, 0]);
	const mine = h.bulges.filter((b) => b.wall === wall).sort((a, b) => a.x - b.x);
	for (const b of mine) {
		const a = b.x - b.top - b.ramp;
		for (let k = 0; k <= M; k++) {
			const x = a + (b.ramp * k) / M;
			pts.push([x, bulgeDepth(b, x)]);
		}
		for (let k = 0; k <= M; k++) {
			const x = b.x + b.top + (b.ramp * k) / M;
			pts.push([x, bulgeDepth(b, x)]);
		}
	}
	const W = h.corners.window;
	const xw = windowFace();
	if (W > 0)
		for (let k = 0; k <= N; k++) {
			const t = ((Math.PI / 2) * k) / N;
			pts.push([xw - W + W * Math.sin(t), W * (1 - Math.cos(t))]);
		}
	else pts.push([xw, 0]);
	return pts.filter(
		(p, k) => k === 0 || Math.hypot(p[0] - pts[k - 1]![0], p[1] - pts[k - 1]![1]) > 1e-6
	);
}

/** A stretch of the hull's face: its points on plan, start to end, each with its depth. */
export interface HullFace {
	readonly wall: HullWall;
	readonly points: readonly { readonly x: number; readonly z: number; readonly depth: number }[];
}

/**
 * The hull's faces, each a corner or a bulge as a polyline on plan, in x
 * order: what render/city/build draws floor to ceiling and core/city/biome
 * makes solid. The flat wall between them is the hold's own.
 */
export function hullFaces(h: Hull): HullFace[] {
	const out: HullFace[] = [];
	for (const wall of HULL_WALLS) {
		const pts = profile(h, wall);
		let run: [number, number][] = [];
		const close = () => {
			if (run.length >= 2)
				out.push({
					wall,
					points: run.map(([x, d]) => ({ x, z: depthZ(wall, d), depth: d }))
				});
			run = [];
		};
		for (let k = 0; k < pts.length; k++) {
			const p = pts[k]!;
			const next = pts[k + 1],
				prev = pts[k - 1];
			// A point belongs to a face if it or a neighbour stands off the wall.
			const inFace = p[1] > 1e-9 || (next && next[1] > 1e-9) || (prev && prev[1] > 1e-9);
			if (inFace) {
				// A flat run between two features ends one face and starts the next.
				if (run.length && p[1] <= 1e-9 && run.at(-1)![1] <= 1e-9) close();
				run.push(p);
			} else close();
		}
		close();
	}
	return out;
}

/**
 * The flat stretches of each long wall the hold dressing stands on (#670):
 * the wall between its corners and bulges, and each bulge's plateau, as
 * [x0, x1, depth], in x order.
 */
export function hullWallRuns(h: Hull, wall: HullWall): [number, number, number][] {
	const out: [number, number, number][] = [];
	const mine = h.bulges.filter((b) => b.wall === wall).sort((a, b) => a.x - b.x);
	let x = CITY.x0 + h.corners[wall];
	for (const b of mine) {
		out.push([x, b.x - b.top - b.ramp, 0]);
		out.push([b.x - b.top, b.x + b.top, b.depth]);
		x = b.x + b.top + b.ramp;
	}
	out.push([x, windowFace() - h.corners.window, 0]);
	return out.filter(([a, b]) => b - a > 1);
}

/** Offsets a polyline (x, depth) by `by` toward the city (its left, going +x), mitred at the joints. */
function offset(pts: readonly [number, number][], by: number): [number, number][] {
	const normals = pts.slice(0, -1).map((p, i) => {
		const q = pts[i + 1]!;
		const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
		return [-(q[1] - p[1]) / l, (q[0] - p[0]) / l] as const;
	});
	return pts.map((p, i) => {
		const a = normals[Math.max(0, i - 1)]!,
			b = normals[Math.min(normals.length - 1, i)]!;
		let nx = a[0] + b[0],
			nz = a[1] + b[1];
		const l = Math.hypot(nx, nz) || 1;
		nx /= l;
		nz /= l;
		const cos = Math.max(0.3, nx * a[0] + nz * a[1]);
		return [p[0] + (nx * by) / cos, p[1] + (nz * by) / cos];
	});
}

/**
 * The perimeter street bent round the hull: one `Way` round each -x corner and
 * each bulge, its centre line the face offset by half its width, running on
 * `lead` m along the grid's perimeter street at each end. The city lies on its
 * `city` side. Its crossings are where the grid's other streets meet it.
 */
export function hullWays(h: Hull, streets: readonly Street[]): Way[] {
	const { road, lead } = HULL_EDGE;
	const half = road / 2;
	const out: Way[] = [];
	const make = (wall: HullWall, face: [number, number][], ends: Street[]) => {
		const centre = offset(face, half);
		const path = centre.map(([x, d]) => ({ x, z: depthZ(wall, d) }));
		const way0: Way = {
			kind: 'hull',
			path,
			width: road,
			median: 0,
			lanes: 1,
			crossings: [],
			medianRuns: []
		};
		// The city is the side away from the face: deeper in from the wall.
		const mid = wayLength(way0) / 2;
		const city =
			wallDepth(wall, pointAt(way0, mid, 1).z) > wallDepth(wall, pointAt(way0, mid, -1).z) ? 1 : -1;
		out.push({ ...way0, city, crossings: hullCrossings(way0, streets, ends) });
	};
	const perimeter = (axis: 'x' | 'z', at: number) =>
		streets.filter((s) => s.axis === axis && Math.abs(s.at - at) < 0.5);
	for (const wall of HULL_WALLS) {
		const along = perimeter('x', depthZ(wall, half));
		const R = h.corners[wall];
		if (R > 0) {
			const face: [number, number][] = [[CITY.x0, R + lead]];
			const N = 16;
			for (let k = 0; k <= N; k++) {
				const t = ((Math.PI / 2) * k) / N;
				face.push([CITY.x0 + R * (1 - Math.cos(t)), R * (1 - Math.sin(t))]);
			}
			face.push([CITY.x0 + R + lead, 0]);
			make(wall, face, [...along, ...perimeter('z', CITY.x0 + half)]);
		}
		for (const b of h.bulges.filter((q) => q.wall === wall).sort((p, q) => p.x - q.x)) {
			const a = b.x - b.top - b.ramp;
			const face: [number, number][] = [[a - lead, 0]];
			const M = 12;
			for (let k = 0; k <= M; k++) {
				const x = a + (b.ramp * k) / M;
				face.push([x, bulgeDepth(b, x)]);
			}
			for (let k = 0; k <= M; k++) {
				const x = b.x + b.top + (b.ramp * k) / M;
				face.push([x, bulgeDepth(b, x)]);
			}
			face.push([b.x + b.top + b.ramp + lead, 0]);
			make(wall, face, along);
		}
	}
	return out;
}

/** Where the grid's streets (but `skip`, the perimeter streets it runs on) meet a hull way's road: [from, to] along it, merged. */
function hullCrossings(
	way: Way,
	streets: readonly Street[],
	skip: readonly Street[]
): [number, number][] {
	const total = wayLength(way);
	const half = way.width / 2;
	const out: [number, number][] = [];
	for (const s of streets) {
		if (skip.includes(s)) continue;
		let start: number | null = null;
		for (let t = 0; t <= total + 1e-9; t += 1) {
			const hit = [-half, 0, half].some((o) => {
				const p = pointAt(way, Math.min(t, total), o);
				const along = s.axis === 'x' ? p.x : p.z,
					across = s.axis === 'x' ? p.z : p.x;
				return Math.abs(across - s.at) <= s.width / 2 && along >= s.from && along <= s.to;
			});
			if (hit && start === null) start = t;
			if (!hit && start !== null) {
				out.push([start, t - 1]);
				start = null;
			}
		}
		if (start !== null) out.push([start, total]);
	}
	out.sort((p, q) => p[0] - q[0]);
	const merged: [number, number][] = [];
	for (const g of out) {
		const last = merged.at(-1);
		if (last && g[0] <= last[1] + 1) last[1] = Math.max(last[1], g[1]);
		else merged.push([g[0], g[1]]);
	}
	return merged;
}

type Rnd = () => number;
const range = (rnd: Rnd, a: number, b: number) => a + (b - a) * rnd();

/** What the hull keeps clear of: the avenue's road where it meets a wall, the highway's deck. */
export interface HullAvoid {
	readonly avenue: Way | null;
	readonly highway: Highway | null;
}

/**
 * A city's hull, from its own stream: the corners, and two or three bulges a
 * long wall, kept off the ends of the hold, off each other, off the avenue
 * where it meets a wall (#664) and off the highway where it runs out through
 * one (#243). A corner the highway leaves the end wall beside is rounded less.
 */
export function makeHull(seed: number, { avenue, highway }: HullAvoid): Hull {
	const rnd = seeded((seed ^ 0x672b0c4d) >>> 0);
	const E = HULL_EDGE;
	const corners = {
		south: E.corner as number,
		north: E.corner as number,
		window: E.corner as number
	};
	const first = highway?.spans[0];
	if (highway && first) {
		const half = highway.width / 2;
		const south = first.z - half - CITY.z0,
			north = CITY.z1 - first.z - half;
		if (south < E.corner + 15)
			corners.south = Math.max(E.minCorner, Math.min(E.corner, south - 15));
		if (north < E.corner + 15)
			corners.north = Math.max(E.minCorner, Math.min(E.corner, north - 15));
	}
	const reach = E.road + E.sidewalk;
	const lo = CITY.x0 + E.fromEnd,
		hi = CITY.x1 - CITY.esplanade - E.fromEsplanade;
	const bulges: Bulge[] = [];
	for (const wall of HULL_WALLS) {
		const want = E.bulges[0] + Math.floor(rnd() * (E.bulges[1] - E.bulges[0] + 1));
		const placed: Bulge[] = [];
		for (let tries = 0; tries < 80 && placed.length < want; tries++) {
			// After half the tries without room, smaller ones.
			const small = tries >= 40;
			const depth = small
				? range(rnd, E.depth[0], (E.depth[0] + E.depth[1]) / 2)
				: range(rnd, ...E.depth);
			const ramp = rampFor(depth) + rnd() * (small ? E.rampSpread / 3 : E.rampSpread);
			const top = small ? range(rnd, E.top[0], (E.top[0] + E.top[1]) / 2) : range(rnd, ...E.top);
			const half = top + ramp + reach;
			if (hi - lo < 2 * half) continue;
			const x = range(rnd, lo + half, hi - half);
			if (placed.some((p) => Math.abs(p.x - x) < half + p.top + p.ramp + reach + E.gap)) continue;
			const near = depthZ(wall, depth + reach + 20);
			const rect: Rect = {
				x0: x - half - 20,
				x1: x + half + 20,
				z0: Math.min(depthZ(wall, 0), near),
				z1: Math.max(depthZ(wall, 0), near)
			};
			if (avenue && hitsWay(avenue, rect, avenue.width / 2 + 20)) continue;
			if (
				highway &&
				(highway.spans.some((s) => hitsSpan(s, highway.width + 40, rect)) ||
					highway.pylons.some(
						(p) =>
							p.x > rect.x0 - 20 && p.x < rect.x1 + 20 && p.z > rect.z0 - 20 && p.z < rect.z1 + 20
					))
			)
				continue;
			placed.push({ wall, x, top, ramp, depth });
		}
		bulges.push(...placed.sort((a, b) => a.x - b.x));
	}
	return { corners, bulges };
}

/** A stretch of a wall, [from, to] metres along it: z for the end wall, x for a long wall. */
export type WallSpan = readonly [number, number];

/**
 * The flat stretches of the hold's three walls a breach may open in (#1177),
 * raw, before any margin: the -x end wall between its two rounded corners (z),
 * and each long wall between its corners and bulges, along x, where its face is
 * the wall's own plane (a bulge's plateau stands off the wall, between two
 * shoulders: no breach opens there). The window wall is never breached.
 *
 * David, 2026-12-13: "when new waves breach the hull, make sure its on a flat
 * part of the hull, not near the curves". Plain numbers, so the hold's walls
 * can travel in a run's rules (core/waves/raid RaidHall) without the layout.
 * With no hull (`?hulledge=off`) each wall is flat end to end.
 */
export interface WallFlats {
	readonly end: readonly WallSpan[];
	readonly south: readonly WallSpan[];
	readonly north: readonly WallSpan[];
}

export function wallFlats(h: Hull | null | undefined): WallFlats {
	if (!h)
		return { end: [[CITY.z0, CITY.z1]], south: [[CITY.x0, CITY.x1]], north: [[CITY.x0, CITY.x1]] };
	const long = (wall: HullWall): WallSpan[] =>
		hullWallRuns(h, wall)
			.filter(([, , depth]) => depth === 0)
			.map(([a, b]) => [a, b] as const);
	return {
		end: [[CITY.z0 + h.corners.south, CITY.z1 - h.corners.north]],
		south: long('south'),
		north: long('north')
	};
}
