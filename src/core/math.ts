/**
 * The small vector, quaternion and easing helpers core shares. Plain functions
 * on plain `{ x, y, z }` objects, so state stays serialisable and engine-free.
 * Render may import this; nothing here may import render.
 */

export interface Vec3 {
	x: number;
	y: number;
	z: number;
}

/** Unit quaternion rotating craft-space vectors into world space. */
export interface Quat extends Vec3 {
	w: number;
}

/**
 * Slack for comparing accumulated step times against a phase length, so a
 * phase that is a whole number of steps long ends on its last step rather
 * than one late.
 */
export const EPSILON_MS = 1e-6;

export const add = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
export const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const scale = (a: Vec3, k: number): Vec3 => ({ x: a.x * k, y: a.y * k, z: a.z * k });
export const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
export const length = (a: Vec3) => Math.hypot(a.x, a.y, a.z);

export function cross(a: Vec3, b: Vec3): Vec3 {
	return {
		x: a.y * b.z - a.z * b.y,
		y: a.z * b.x - a.x * b.z,
		z: a.x * b.y - a.y * b.x
	};
}

/** The Hamilton product a * b: b's rotation first, then a's. */
export function multiply(a: Quat, b: Quat): Quat {
	return {
		x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
		y: a.w * b.y + a.y * b.w + a.z * b.x - a.x * b.z,
		z: a.w * b.z + a.z * b.w + a.x * b.y - a.y * b.x,
		w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z
	};
}

/** Rescales a quaternion to unit length, undoing the drift of repeated products. */
export function normalizeQuat(q: Quat): Quat {
	const n = Math.hypot(q.x, q.y, q.z, q.w);
	return { x: q.x / n, y: q.y / n, z: q.z / n, w: q.w / n };
}

export function rotateVector(q: Quat, v: Vec3): Vec3 {
	// q * v * conjugate(q), expanded for a unit quaternion.
	const tx = 2 * (q.y * v.z - q.z * v.y);
	const ty = 2 * (q.z * v.x - q.x * v.z);
	const tz = 2 * (q.x * v.y - q.y * v.x);
	return {
		x: v.x + q.w * tx + q.y * tz - q.z * ty,
		y: v.y + q.w * ty + q.z * tx - q.x * tz,
		z: v.z + q.w * tz + q.x * ty - q.y * tx
	};
}

export const clamp = (value: number, min: number, max: number) =>
	Math.max(min, Math.min(max, value));

export function smoothstep(edge0: number, edge1: number, x: number): number {
	const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
	return t * t * (3 - 2 * t);
}

/*
 * Exponential easing, framerate-independent, in two forms that round
 * differently and so are kept apart rather than merged:
 *
 * - `approach` moves a value toward a target by -expm1(-dt/tau), which keeps
 *   full precision for steps much shorter than tau. Speed and thrust use it.
 * - `decay` is the fraction exp(-dt/tau) that remains of a gap, for callers
 *   that scale a gap or an arc by it directly (lean, shake, chase boom).
 */

/** Eases `current` toward `target` with time constant `tauSeconds`. Snaps when tau is not positive. */
export function approach(
	current: number,
	target: number,
	dtMs: number,
	tauSeconds: number
): number {
	const blend = tauSeconds > 0 ? -Math.expm1(-dtMs / 1000 / tauSeconds) : 1;
	return current + (target - current) * blend;
}

/** The share of a gap left after `dtMs` with time constant `tauSeconds`; 0 when tau is not positive. */
export function decay(dtMs: number, tauSeconds: number): number {
	return tauSeconds <= 0 ? 0 : Math.exp(-dtMs / (tauSeconds * 1000));
}

/**
 * Spherical interpolation from a toward b by `fraction`, the shorter way round.
 * `maxArc` caps the arc a fraction of 1 may cover.
 */
export function slerp(a: Quat, b: Quat, fraction: number, maxArc = Math.PI): Quat {
	const dot = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w;
	const angle = Math.acos(Math.min(1, Math.abs(dot)));
	if (angle < 1e-8) return a;
	const t = fraction * Math.min(1, maxArc / (2 * angle));
	const denominator = Math.sin(angle);
	const first = Math.sin((1 - t) * angle) / denominator;
	const second = (Math.sin(t * angle) / denominator) * (dot < 0 ? -1 : 1);
	return {
		x: first * a.x + second * b.x,
		y: first * a.y + second * b.y,
		z: first * a.z + second * b.z,
		w: first * a.w + second * b.w
	};
}
