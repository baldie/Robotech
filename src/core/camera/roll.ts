import { decay, multiply, type Quat } from '../math';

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
	return target + (lean - target) * decay(dtMs, LEAN_RESPONSE);
}

/** The orientation to draw: the sim's own, turned by the lean about the craft's nose. */
export function leanOrientation(q: Quat, lean: number): Quat {
	if (lean === 0) return q;
	// The lean is in body space, so it multiplies on the right.
	return multiply(q, { x: 0, y: 0, z: Math.sin(lean / 2), w: Math.cos(lean / 2) });
}
