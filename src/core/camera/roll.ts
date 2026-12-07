import type { Quat } from '../flight/model';

/**
 * The world rolls when the fighter rolls (#84 = A): the chase camera banks with
 * it, so the horizon, stars and SDF-1 turn, while the model only leans this far
 * toward the held roll.
 */
export const LEAN_DEG = 10;
const MAX_LEAN = (LEAN_DEG * Math.PI) / 180;

/** How fast the lean follows the stick, in seconds. Taste call. */
const LEAN_RESPONSE = 0.12;

/**
 * Eases the model's lean toward the held roll. The lean is a body-Z angle in
 * radians with the flight model's sign: holding roll +1 turns the craft by a
 * negative angle about its nose (arcade.ts), so it leans to -maxLean.
 */
export function stepLean(lean: number, roll: number, dtMs: number, maxLean = MAX_LEAN): number {
	const target = -roll * maxLean;
	return target + (lean - target) * Math.exp(-dtMs / (LEAN_RESPONSE * 1000));
}

/** The orientation to draw: the sim's own, turned by the lean about the craft's nose. */
export function leanOrientation(q: Quat, lean: number): Quat {
	if (lean === 0) return q;
	const s = Math.sin(lean / 2);
	const c = Math.cos(lean / 2);
	// q * (0, 0, s, c): the lean is in body space, so it multiplies on the right.
	return {
		x: q.x * c + q.y * s,
		y: q.y * c - q.x * s,
		z: q.z * c + q.w * s,
		w: q.w * c - q.z * s
	};
}
