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

type V3 = readonly [number, number, number];

/** One triangle's unit normal and corners, as `overlapArea` takes them. */
interface Tri {
	readonly n: V3;
	readonly p: readonly V3[];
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
	// Flat arrays, nothing allocated a triangle or a pair (#3113): a kit's every floor
	// face comes through here as the city loads, a tenth of its build when each was objects.
	const count = Math.floor(indices.length / 3);
	const corners = new Float64Array(count * 9);
	const normals = new Float64Array(count * 3);
	const lo = new Float64Array(count * 3);
	const hi = new Float64Array(count * 3);
	const buckets = new Map<number, number[]>();
	// Wide buckets: n · p carries the normal's rounding times the distance from the origin.
	const step = 0.25;
	for (let t = 0; t < count; t++) {
		const at = t * 9;
		for (let k = 0; k < 3; k++) {
			const v = indices[t * 3 + k]! * 3;
			for (let c = 0; c < 3; c++) corners[at + k * 3 + c] = positions[v + c]!;
		}
		const ax = corners[at]!,
			ay = corners[at + 1]!,
			az = corners[at + 2]!;
		const ux = corners[at + 3]! - ax,
			uy = corners[at + 4]! - ay,
			uz = corners[at + 5]! - az;
		const wx = corners[at + 6]! - ax,
			wy = corners[at + 7]! - ay,
			wz = corners[at + 8]! - az;
		let nx = uy * wz - uz * wy,
			ny = uz * wx - ux * wz,
			nz = ux * wy - uy * wx;
		const len = Math.hypot(nx, ny, nz);
		// Twice the area: skip degenerate triangles.
		if (len < 2e-4) continue;
		nx /= len;
		ny /= len;
		nz /= len;
		normals[t * 3] = nx;
		normals[t * 3 + 1] = ny;
		normals[t * 3 + 2] = nz;
		for (let c = 0; c < 3; c++) {
			lo[t * 3 + c] = Math.min(corners[at + c]!, corners[at + 3 + c]!, corners[at + 6 + c]!);
			hi[t * 3 + c] = Math.max(corners[at + c]!, corners[at + 3 + c]!, corners[at + 6 + c]!);
		}
		const key = bucketOf(nx, ny, nz, Math.floor((nx * ax + ny * ay + nz * az) / step));
		const list = buckets.get(key);
		if (list) list.push(t);
		else buckets.set(key, [t]);
	}
	const corner = (t: number, k: number): V3 => [
		corners[t * 9 + k * 3]!,
		corners[t * 9 + k * 3 + 1]!,
		corners[t * 9 + k * 3 + 2]!
	];
	const triOf = (t: number): Tri => ({
		n: [normals[t * 3]!, normals[t * 3 + 1]!, normals[t * 3 + 2]!],
		p: [corner(t, 0), corner(t, 1), corner(t, 2)]
	});
	const out: Overlap[] = [];
	const seen = new Set<number>();
	for (const [key, list] of buckets) {
		// This bucket and the next plane up, so a pair astride a bucket edge is still met.
		const up = buckets.get(key + 1);
		if (!up && list.length < 2) continue;
		const all = up ? [...list, ...up] : [...list];
		all.sort((x, y) => lo[x * 3]! - lo[y * 3]!);
		for (let i = 0; i < all.length; i++) {
			const x = all[i]!;
			const x3 = x * 3;
			const reach = hi[x3]! + pad;
			const nx = normals[x3]!,
				ny = normals[x3 + 1]!,
				nz = normals[x3 + 2]!;
			const ax = corners[x * 9]!,
				ay = corners[x * 9 + 1]!,
				az = corners[x * 9 + 2]!;
			for (let j = i + 1; j < all.length; j++) {
				const y = all[j]!;
				const y3 = y * 3;
				if (lo[y3]! > reach) break;
				if (lo[y3 + 1]! > hi[x3 + 1]! + pad || lo[x3 + 1]! > hi[y3 + 1]! + pad) continue;
				if (lo[y3 + 2]! > hi[x3 + 2]! + pad || lo[x3 + 2]! > hi[y3 + 2]! + pad) continue;
				if (nx * normals[y3]! + ny * normals[y3 + 1]! + nz * normals[y3 + 2]! < 0.9999) continue;
				// Each of y's corners off x's plane, measured from x's own corner: n · p is
				// a kilometre or more out here, and its rounding alone would be centimetres.
				let apart = 0;
				for (let q = y * 9; q < y * 9 + 9; q += 3) {
					const off =
						nx * (corners[q]! - ax) + ny * (corners[q + 1]! - ay) + nz * (corners[q + 2]! - az);
					apart = Math.max(apart, Math.abs(off));
				}
				if (apart > gap) continue;
				const pair = x < y ? x * count + y : y * count + x;
				if (seen.has(pair)) continue;
				seen.add(pair);
				const a = triOf(x);
				const area = overlapArea(a, triOf(y));
				if (area < minArea) continue;
				out.push({
					a: x,
					b: y,
					normal: a.n,
					offset: nx * ax + ny * ay + nz * az,
					area,
					at: a.p[0]!,
					apart
				});
				if (out.length >= limit) return out;
			}
		}
	}
	return out;
}

/** Planes to a normal's bucket: enough for 131 km either side of the origin. */
const PLANES = 2 ** 20;

/** A bucket's number: its normal to a two-hundredth, then its plane, so the next plane up is the next number. */
function bucketOf(nx: number, ny: number, nz: number, plane: number): number {
	const n = (x: number) => Math.round(x * 200) + 200;
	return ((n(nx) * 401 + n(ny)) * 401 + n(nz)) * PLANES + plane + PLANES / 2;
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
