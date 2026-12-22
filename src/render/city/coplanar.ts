// Coplanar overlaps (#486): two triangles of one mesh lying in the same plane,
// facing the same way and covering the same ground. The depth buffer cannot
// order them, so which one draws changes from pixel to pixel as the camera
// moves: z-fighting. Pure arithmetic on flat arrays, for the tests.
import { FIGHT_GAP } from '../coplanar';

/** Where two faces fight: the plane they share and how much of it they both cover. */
export interface Overlap {
	/** Triangle indices (into the index list, divided by 3). */
	readonly a: number;
	readonly b: number;
	/** Unit normal of `a`, and its plane's offset (n · p). */
	readonly normal: readonly [number, number, number];
	readonly offset: number;
	/** Square metres both cover. */
	readonly area: number;
	/** A point in `a`, to find it by. */
	readonly at: readonly [number, number, number];
	/** How far (m) `b`'s corners lie off `a`'s plane, at most: 0 for one plane. */
	readonly apart: number;
}

export interface CoplanarOptions {
	/**
	 * Planes closer than this (m) count as one: by default the rule's FIGHT_GAP
	 * (render/coplanar), what fights at play distance (#1531).
	 */
	readonly gap?: number;
	/** Overlaps smaller than this (m²) are ignored: shared edges, slivers. */
	readonly minArea?: number;
	/** Stop after this many. */
	readonly limit?: number;
	/**
	 * How far apart (m) two faces' boxes may be and still be compared: `gap`
	 * by default, as it must be. Faces `gap` apart in height are that far apart
	 * in their boxes too, so a smaller pad misses them. It was a millimetre
	 * whatever the gap (#1515, #1531), so every check met only faces in one
	 * plane and missed those a few millimetres off it.
	 */
	readonly pad?: number;
}

interface Tri {
	readonly i: number;
	readonly n: [number, number, number];
	readonly d: number;
	readonly p: [number, number, number][];
	readonly lo: [number, number, number];
	readonly hi: [number, number, number];
}

/**
 * Same-facing, overlapping triangles in one plane, in a mesh's positions and
 * indices. Faces back to back (a wall and the back of a box against it) are
 * fine: the material culls the one facing away, so they are not reported.
 */
export function coplanarOverlaps(
	positions: ArrayLike<number>,
	indices: ArrayLike<number>,
	{ gap = FIGHT_GAP, minArea = 0.01, limit = 50, pad = gap }: CoplanarOptions = {}
): Overlap[] {
	const buckets = new Map<string, Tri[]>();
	const tris: Tri[] = [];
	// Wide buckets: n · p carries the normal's rounding times the distance from the origin.
	const step = 0.25;
	for (let t = 0; t < indices.length; t += 3) {
		const p = [0, 1, 2].map((k) => {
			const v = indices[t + k]! * 3;
			return [positions[v]!, positions[v + 1]!, positions[v + 2]!] as [number, number, number];
		});
		const [a, b, c] = p as [
			[number, number, number],
			[number, number, number],
			[number, number, number]
		];
		const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
		const w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
		const n: [number, number, number] = [
			u[1]! * w[2]! - u[2]! * w[1]!,
			u[2]! * w[0]! - u[0]! * w[2]!,
			u[0]! * w[1]! - u[1]! * w[0]!
		];
		const len = Math.hypot(...n);
		// Twice the area: skip degenerate triangles.
		if (len < 2e-4) continue;
		n[0] /= len;
		n[1] /= len;
		n[2] /= len;
		const d = n[0] * a[0] + n[1] * a[1] + n[2] * a[2];
		const lo: [number, number, number] = [0, 1, 2].map((k) => Math.min(a[k]!, b[k]!, c[k]!)) as [
			number,
			number,
			number
		];
		const hi: [number, number, number] = [0, 1, 2].map((k) => Math.max(a[k]!, b[k]!, c[k]!)) as [
			number,
			number,
			number
		];
		const tri: Tri = { i: t / 3, n, d, p, lo, hi };
		tris.push(tri);
		const key = `${n.map((x) => Math.round(x * 200)).join(',')}|${Math.floor(d / step)}`;
		let list = buckets.get(key);
		if (!list) buckets.set(key, (list = []));
		list.push(tri);
	}
	const out: Overlap[] = [];
	const seen = new Set<string>();
	for (const [key, list] of buckets) {
		// This bucket and the next plane up, so a pair astride a bucket edge is still met.
		const [nk, dk] = key.split('|') as [string, string];
		const up = buckets.get(`${nk}|${Number(dk) + 1}`) ?? [];
		const all = [...list, ...up];
		all.sort((x, y) => x.lo[0] - y.lo[0]);
		for (let i = 0; i < all.length; i++) {
			const x = all[i]!;
			for (let j = i + 1; j < all.length; j++) {
				const y = all[j]!;
				if (y.lo[0] > x.hi[0] + pad) break;
				if (y.lo[1] > x.hi[1] + pad || x.lo[1] > y.hi[1] + pad) continue;
				if (y.lo[2] > x.hi[2] + pad || x.lo[2] > y.hi[2] + pad) continue;
				if (x.n[0] * y.n[0] + x.n[1] * y.n[1] + x.n[2] * y.n[2] < 0.9999) continue;
				// Each of y's corners off x's plane, measured from x's own corner: n · p is
				// a kilometre or more out here, and its rounding alone would be centimetres.
				const a = x.p[0]!;
				const off = y.p.map((q) => dot(x.n, [q[0] - a[0], q[1] - a[1], q[2] - a[2]]));
				if (off.some((o) => Math.abs(o) > gap)) continue;
				const pair = x.i < y.i ? `${x.i}:${y.i}` : `${y.i}:${x.i}`;
				if (seen.has(pair)) continue;
				seen.add(pair);
				const area = overlapArea(x, y);
				if (area < minArea) continue;
				out.push({
					a: x.i,
					b: y.i,
					normal: x.n,
					offset: x.d,
					area,
					at: x.p[0]!,
					apart: Math.max(...off.map(Math.abs))
				});
				if (out.length >= limit) return out;
			}
		}
	}
	return out;
}

/** Area (m²) two coplanar triangles share: both projected on the plane, one clipped by the other. */
function overlapArea(x: Tri, y: Tri): number {
	// Two axes in the plane.
	const n = x.n;
	const ref = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
	const e1 = normalize(cross(n, ref));
	const e2 = cross(n, e1);
	const flat = (p: readonly number[]): [number, number] => [dot(p, e1), dot(p, e2)];
	let poly = ccw(x.p.map(flat));
	const clip = ccw(y.p.map(flat));
	for (let k = 0; k < 3 && poly.length; k++) {
		const a = clip[k]!;
		const b = clip[(k + 1) % 3]!;
		poly = clipBy(poly, a, b);
	}
	return Math.abs(signedArea(poly));
}

function clipBy(poly: [number, number][], a: [number, number], b: [number, number]) {
	const side = (p: [number, number]) =>
		(b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
	const out: [number, number][] = [];
	for (let i = 0; i < poly.length; i++) {
		const p = poly[i]!;
		const q = poly[(i + 1) % poly.length]!;
		const sp = side(p);
		const sq = side(q);
		if (sp >= 0) out.push(p);
		if (sp >= 0 !== sq >= 0) {
			const t = sp / (sp - sq);
			out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
		}
	}
	return out;
}

function ccw(p: [number, number][]): [number, number][] {
	return signedArea(p) < 0 ? [...p].reverse() : p;
}

function signedArea(p: readonly [number, number][]): number {
	let s = 0;
	for (let i = 0; i < p.length; i++) {
		const a = p[i]!;
		const b = p[(i + 1) % p.length]!;
		s += a[0] * b[1] - b[0] * a[1];
	}
	return s / 2;
}

const dot = (a: readonly number[], b: readonly number[]) =>
	a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const cross = (a: readonly number[], b: readonly number[]): [number, number, number] => [
	a[1]! * b[2]! - a[2]! * b[1]!,
	a[2]! * b[0]! - a[0]! * b[2]!,
	a[0]! * b[1]! - a[1]! * b[0]!
];
function normalize(v: [number, number, number]): [number, number, number] {
	const l = Math.hypot(...v) || 1;
	return [v[0] / l, v[1] / l, v[2] / l];
}
