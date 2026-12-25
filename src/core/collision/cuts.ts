import type { Vec3 } from '../math';
import type { Box } from './proxy';

/** A half-space: inside where dot(normal, p) <= offset. `normal` is a unit vector. */
export interface Cut {
	readonly normal: Vec3;
	readonly offset: number;
}

/** One flat face of a convex solid: the plane it lies in and its corners, in order round it. */
export interface Face extends Cut {
	readonly ring: readonly Vec3[];
}

const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;

/** The part of a polygon inside a half-space. */
function clip(ring: readonly Vec3[], { normal, offset }: Cut): Vec3[] {
	const out: Vec3[] = [];
	for (let i = 0; i < ring.length; i++) {
		const a = ring[i]!;
		const b = ring[(i + 1) % ring.length]!;
		const da = dot(normal, a) - offset;
		const db = dot(normal, b) - offset;
		if (da <= 0) out.push(a);
		if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
			const t = da / (da - db);
			out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });
		}
	}
	return out;
}

/** Corners nearer than this (m) are one, and a face smaller than `SPECK` (m²) is none: a plane that only grazes a corner leaves such a face, and rounding turns it any way. */
const SAME = 1e-4;
const SPECK = 1e-7;

const distinct = (ring: readonly Vec3[]) =>
	ring.filter((p, i) => {
		const q = ring[(i + 1) % ring.length]!;
		return Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) > SAME;
	});

function area(ring: readonly Vec3[]): number {
	const a = ring[0]!;
	const sum = { x: 0, y: 0, z: 0 };
	for (let i = 1; i + 1 < ring.length; i++) {
		const b = ring[i]!;
		const c = ring[i + 1]!;
		const [ux, uy, uz] = [b.x - a.x, b.y - a.y, b.z - a.z];
		const [vx, vy, vz] = [c.x - a.x, c.y - a.y, c.z - a.z];
		sum.x += uy * vz - uz * vy;
		sum.y += uz * vx - ux * vz;
		sum.z += ux * vy - uy * vx;
	}
	return Math.hypot(sum.x, sum.y, sum.z) / 2;
}

/** The faces of the solid inside all of `planes` (which must close it). A plane that bounds nothing has none. */
export function facesOf(planes: readonly Cut[]): Face[] {
	const FAR = 1e5;
	const out: Face[] = [];
	planes.forEach((plane, i) => {
		const { normal: n, offset } = plane;
		// A big square in the plane, cut down by all the others.
		const up = Math.abs(n.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
		const u = {
			x: up.y * n.z - up.z * n.y,
			y: up.z * n.x - up.x * n.z,
			z: up.x * n.y - up.y * n.x
		};
		const l = Math.hypot(u.x, u.y, u.z);
		u.x /= l;
		u.y /= l;
		u.z /= l;
		const v = { x: n.y * u.z - n.z * u.y, y: n.z * u.x - n.x * u.z, z: n.x * u.y - n.y * u.x };
		const at = (s: number, t: number) => ({
			x: n.x * offset + (u.x * s + v.x * t) * FAR,
			y: n.y * offset + (u.y * s + v.y * t) * FAR,
			z: n.z * offset + (u.z * s + v.z * t) * FAR
		});
		let ring: Vec3[] = [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)];
		for (let k = 0; k < planes.length && ring.length; k++) {
			if (k === i) continue;
			const other = planes[k]!;
			// The same plane twice: the first of them has the face.
			if (dot(other.normal, n) > 1 - 1e-9 && Math.abs(other.offset - offset) < 1e-6) {
				if (k < i) ring = [];
				continue;
			}
			ring = clip(ring, other);
		}
		ring = distinct(ring);
		if (ring.length >= 3 && area(ring) > SPECK) out.push({ normal: n, offset, ring });
	});
	return out;
}

const cache = new WeakMap<Box, readonly Face[]>();

/** A cut box's faces, box-local, worked out once: a box with cuts never changes. */
export function boxFaces(b: Box): readonly Face[] {
	let faces = cache.get(b);
	if (!faces) {
		const { x, y, z } = b.half;
		faces = facesOf([
			{ normal: { x: 1, y: 0, z: 0 }, offset: x },
			{ normal: { x: -1, y: 0, z: 0 }, offset: x },
			{ normal: { x: 0, y: 1, z: 0 }, offset: y },
			{ normal: { x: 0, y: -1, z: 0 }, offset: y },
			{ normal: { x: 0, y: 0, z: 1 }, offset: z },
			{ normal: { x: 0, y: 0, z: -1 }, offset: z },
			...(b.cuts ?? [])
		]);
		cache.set(b, faces);
	}
	return faces;
}

/** The nearest point of a face to `p`, which lies in front of it. */
function onFace({ normal: n, offset, ring }: Face, p: Vec3): Vec3 {
	const gap = dot(n, p) - offset;
	const flat = { x: p.x - n.x * gap, y: p.y - n.y * gap, z: p.z - n.z * gap };
	let inside = true;
	let best = ring[0]!;
	let least = Infinity;
	for (let i = 0; i < ring.length; i++) {
		const a = ring[i]!;
		const b = ring[(i + 1) % ring.length]!;
		const e = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
		const f = { x: flat.x - a.x, y: flat.y - a.y, z: flat.z - a.z };
		// Outside this edge: its side of the ring, seen along the normal.
		const side =
			n.x * (e.y * f.z - e.z * f.y) + n.y * (e.z * f.x - e.x * f.z) + n.z * (e.x * f.y - e.y * f.x);
		if (side >= 0) continue;
		inside = false;
		const ll = dot(e, e);
		const t = ll > 0 ? Math.max(0, Math.min(1, dot(e, f) / ll)) : 0;
		const q = { x: a.x + e.x * t, y: a.y + e.y * t, z: a.z + e.z * t };
		const d = (q.x - flat.x) ** 2 + (q.y - flat.y) ** 2 + (q.z - flat.z) ** 2;
		if (d < least) {
			least = d;
			best = q;
		}
	}
	return inside ? flat : best;
}

/**
 * The nearest point of a cut box to box-local `p`, or, for a point inside it,
 * null and the face it is nearest to.
 */
export function nearestOnCut(
	b: Box,
	p: Vec3
): { readonly point: Vec3 | null; readonly face: Face | null; readonly depth: number } {
	let point: Vec3 | null = null;
	let least = Infinity;
	let face: Face | null = null;
	let depth = Infinity;
	for (const f of boxFaces(b)) {
		const gap = dot(f.normal, p) - f.offset;
		if (gap <= 0) {
			if (-gap < depth) {
				depth = -gap;
				face = f;
			}
			continue;
		}
		// No face nearer than its plane.
		if (gap * gap >= least) continue;
		const q = onFace(f, p);
		const d = (q.x - p.x) ** 2 + (q.y - p.y) ** 2 + (q.z - p.z) ** 2;
		if (d < least) {
			least = d;
			point = q;
		}
	}
	return { point, face, depth };
}

/** The top of a cut box over box-local (x, z), or null where the cuts leave nothing there. */
export function cutTop(b: Box, x: number, z: number): number | null {
	let top = b.half.y;
	let bottom = -b.half.y;
	for (const { normal: n, offset } of b.cuts ?? []) {
		const rest = offset - n.x * x - n.z * z;
		if (n.y > 1e-9) top = Math.min(top, rest / n.y);
		else if (n.y < -1e-9) bottom = Math.max(bottom, rest / n.y);
		else if (rest < 0) return null;
	}
	return top >= bottom ? top : null;
}

/**
 * A circle at box-local (x, z) pushed clear of a cut box on plan, where the
 * box stands at box-local height `y` (#2891): out to `radius` from the edge the
 * cuts leave it there, by the shortest way, never to the side of the whole
 * box. Null where it is clear already, or the box is not that tall.
 */
export function outOfCut(
	b: Box,
	x: number,
	y: number,
	z: number,
	radius: number
): { readonly x: number; readonly z: number } | null {
	const { half } = b;
	if (y >= half.y || y <= -half.y) return null;
	let ring: Vec3[] = [
		{ x: -half.x, y: 0, z: -half.z },
		{ x: half.x, y: 0, z: -half.z },
		{ x: half.x, y: 0, z: half.z },
		{ x: -half.x, y: 0, z: half.z }
	];
	for (const { normal: n, offset } of b.cuts ?? []) {
		// The cut's own line at this height; a level one is all in or all out.
		const l = Math.hypot(n.x, n.z);
		const rest = offset - n.y * y;
		if (l < 1e-9) {
			if (rest < 0) return null;
			continue;
		}
		ring = clip(ring, { normal: { x: n.x / l, y: 0, z: n.z / l }, offset: rest / l });
		if (ring.length < 3) return null;
	}
	let inside = true;
	let least = Infinity;
	let at = { x, z };
	let out = { x: 1, z: 0 };
	for (let i = 0; i < ring.length; i++) {
		const p = ring[i]!,
			q = ring[(i + 1) % ring.length]!;
		const ex = q.x - p.x,
			ez = q.z - p.z;
		const l = Math.hypot(ex, ez);
		if (l < 1e-9) continue;
		// The ring runs so that its outside is this way.
		const side = ((x - p.x) * ez - (z - p.z) * ex) / l;
		if (side > 0) inside = false;
		const t = Math.max(0, Math.min(1, ((x - p.x) * ex + (z - p.z) * ez) / (l * l)));
		const near = { x: p.x + ex * t, z: p.z + ez * t };
		const d = Math.hypot(x - near.x, z - near.z);
		if (d < least) {
			least = d;
			at = near;
			out = { x: ez / l, z: -ex / l };
		}
	}
	if (least === Infinity || (!inside && least >= radius - 1e-9)) return null;
	if (!inside && least > 1e-9) out = { x: (x - at.x) / least, z: (z - at.z) / least };
	return { x: at.x + out.x * radius, z: at.z + out.z * radius };
}
