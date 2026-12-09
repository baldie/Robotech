import { rotateVector, type Quat, type Vec3 } from '../math';

/** Overlaps shallower than this (metres) are rounding, not contact. */
const SURFACE_EPSILON = 1e-6;

/**
 * An oriented box: a collision proxy standing in for part of a hull. The
 * renderer never sees these; they are cheap stand-ins for a mesh that would be
 * far too expensive (and too jagged to slide along) to collide against.
 */
export interface Box {
	center: Vec3;
	/** Half the box's size along each of its local axes, in metres. */
	half: Vec3;
	/** Rotates box-local vectors into world space. */
	orientation: Quat;
}

export interface PushOut {
	position: Vec3;
	/** Unit direction the sphere was pushed in, away from the hull. */
	normal: Vec3;
	depth: number;
}

export interface Sweep {
	position: Vec3;
	/** Unit direction of the total push, or null if the sweep touched nothing. */
	normal: Vec3 | null;
}

const IDENTITY: Quat = { x: 0, y: 0, z: 0, w: 1 };
const AXES = ['x', 'y', 'z'] as const;
/** Resolution passes per query. Enough for a sphere wedged where boxes meet. */
const PASSES = 4;

export function box(center: Vec3, half: Vec3, orientation: Quat = IDENTITY): Box {
	return { center, half, orientation };
}

function conjugate(q: Quat): Quat {
	return { x: -q.x, y: -q.y, z: -q.z, w: q.w };
}

/** Drops negative zero so results compare cleanly. */
function tidy(v: Vec3): Vec3 {
	return { x: v.x + 0, y: v.y + 0, z: v.z + 0 };
}

/** Moves `p` out of one box to `radius` from its surface; returns p if clear. */
function resolve(b: Box, p: Vec3, radius: number): Vec3 {
	const local = rotateVector(conjugate(b.orientation), {
		x: p.x - b.center.x,
		y: p.y - b.center.y,
		z: p.z - b.center.z
	});
	const closest = {
		x: Math.max(-b.half.x, Math.min(b.half.x, local.x)),
		y: Math.max(-b.half.y, Math.min(b.half.y, local.y)),
		z: Math.max(-b.half.z, Math.min(b.half.z, local.z))
	};
	const away = { x: local.x - closest.x, y: local.y - closest.y, z: local.z - closest.z };
	const distance = Math.hypot(away.x, away.y, away.z);
	let target: Vec3;
	if (distance > 0) {
		// Within a micrometre of the surface counts as clear: rounding must not
		// become a contact with a noise normal (#57 review).
		if (distance >= radius - SURFACE_EPSILON) return p;
		const scale = radius / distance;
		target = {
			x: closest.x + away.x * scale,
			y: closest.y + away.y * scale,
			z: closest.z + away.z * scale
		};
	} else {
		// The centre is inside: leave through the nearest face.
		let axis: (typeof AXES)[number] = 'x';
		for (const a of AXES) {
			if (b.half[a] - Math.abs(local[a]) < b.half[axis] - Math.abs(local[axis])) axis = a;
		}
		target = { ...local };
		target[axis] = (local[axis] < 0 ? -1 : 1) * (b.half[axis] + radius);
	}
	const world = rotateVector(b.orientation, target);
	return { x: b.center.x + world.x, y: b.center.y + world.y, z: b.center.z + world.z };
}

/**
 * Pushes a sphere at `p` clear of every box. Returns null when it already was.
 */
export function pushOut(boxes: readonly Box[], p: Vec3, radius: number): PushOut | null {
	let position = p;
	for (let pass = 0; pass < PASSES; pass++) {
		const before = position;
		for (const b of boxes) position = resolve(b, position, radius);
		if (before === position) break;
	}
	if (position === p) return null;
	const d = { x: position.x - p.x, y: position.y - p.y, z: position.z - p.z };
	const depth = Math.hypot(d.x, d.y, d.z);
	if (depth < SURFACE_EPSILON) return null;
	return {
		position: tidy(position),
		normal: tidy({ x: d.x / depth, y: d.y / depth, z: d.z / depth }),
		depth
	};
}

/**
 * Moves a sphere from `from` to `to`, resolving against the boxes in substeps
 * no longer than half its radius. A centre that moves at most a radius per
 * substep cannot cross the middle of any box from outside, so the push always
 * goes back the way it came: no tunnelling at any speed. Motion along the
 * surface survives each push, which is what makes the sphere slide.
 */
export function sweep(boxes: readonly Box[], from: Vec3, to: Vec3, radius: number): Sweep {
	const delta = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
	const steps = Math.max(1, Math.ceil(Math.hypot(delta.x, delta.y, delta.z) / (radius / 2)));
	let position = from;
	const pushed = { x: 0, y: 0, z: 0 };
	for (let i = 0; i < steps; i++) {
		// Each substep carries the moves so far, so earlier pushes are kept.
		const next = {
			x: position.x + delta.x / steps,
			y: position.y + delta.y / steps,
			z: position.z + delta.z / steps
		};
		const hit = pushOut(boxes, next, radius);
		position = hit ? hit.position : next;
		if (hit) {
			pushed.x += hit.position.x - next.x;
			pushed.y += hit.position.y - next.y;
			pushed.z += hit.position.z - next.z;
		}
	}
	const length = Math.hypot(pushed.x, pushed.y, pushed.z);
	if (length === 0) return { position: to, normal: null };
	return {
		position: tidy(position),
		normal: tidy({ x: pushed.x / length, y: pushed.y / length, z: pushed.z / length })
	};
}

/** An axis-aligned box, world space. */
export interface Bounds {
	min: Vec3;
	max: Vec3;
}

/** The axis-aligned box around every proxy. Proxies are fixed, so build it once. */
export function bounds(boxes: readonly Box[]): Bounds {
	const min = { x: Infinity, y: Infinity, z: Infinity };
	const max = { x: -Infinity, y: -Infinity, z: -Infinity };
	for (const b of boxes) {
		// A box's reach along a world axis is the sum of its half-sizes projected onto it.
		const ax = rotateVector(b.orientation, { x: b.half.x, y: 0, z: 0 });
		const ay = rotateVector(b.orientation, { x: 0, y: b.half.y, z: 0 });
		const az = rotateVector(b.orientation, { x: 0, y: 0, z: b.half.z });
		for (const a of AXES) {
			const reach = Math.abs(ax[a]) + Math.abs(ay[a]) + Math.abs(az[a]);
			min[a] = Math.min(min[a], b.center[a] - reach);
			max[a] = Math.max(max[a], b.center[a] + reach);
		}
	}
	return { min, max };
}

/** Slack beyond the radius for the rounding of sweep's substeps, metres. */
const CLEAR_MARGIN = 1;

/**
 * True when a sphere moving from `from` to `to` stays more than `radius` from
 * the bounds the whole way, so `sweep` would find nothing. A cheap test to run
 * first: far from the ship it saves every substep's allocations.
 */
export function clearOf(b: Bounds, from: Vec3, to: Vec3, radius: number): boolean {
	const pad = radius + CLEAR_MARGIN;
	return AXES.some(
		(a) => Math.max(from[a], to[a]) < b.min[a] - pad || Math.min(from[a], to[a]) > b.max[a] + pad
	);
}

/**
 * How far along a ray (`direction` a unit vector) it first meets any box, up
 * to `maxDistance`; null if it meets none. A ray starting inside a box meets
 * it at 0. The gun's rounds (#220) fly these.
 */
export function raycast(
	boxes: readonly Box[],
	origin: Vec3,
	direction: Vec3,
	maxDistance: number
): number | null {
	let nearest = maxDistance;
	let found = false;
	for (const b of boxes) {
		const inverse = conjugate(b.orientation);
		const o = rotateVector(inverse, {
			x: origin.x - b.center.x,
			y: origin.y - b.center.y,
			z: origin.z - b.center.z
		});
		const d = rotateVector(inverse, direction);
		let near = 0;
		let far = nearest;
		let missed = false;
		for (const a of AXES) {
			const h = b.half[a];
			if (Math.abs(d[a]) < 1e-12) {
				if (o[a] < -h || o[a] > h) {
					missed = true;
					break;
				}
				continue;
			}
			let t0 = (-h - o[a]) / d[a];
			let t1 = (h - o[a]) / d[a];
			if (t0 > t1) [t0, t1] = [t1, t0];
			if (t0 > near) near = t0;
			if (t1 < far) far = t1;
			if (near > far) {
				missed = true;
				break;
			}
		}
		if (!missed && near <= nearest) {
			nearest = near;
			found = true;
		}
	}
	return found ? nearest : null;
}
