// What any heavy machine on joints (./jointedModel) needs to move (#3246, #3247): easing,
// feet that keep to the ground as it goes along, and the arithmetic of a leg.
import { Vector3, type Quaternion } from '@babylonjs/core/Maths/math.vector';
import type { Side } from './shockTrooperModel';

/** What a body does with itself, from how it stands: moved (m) and turned (radians) about its hips. */
export interface BodyMove {
	readonly side?: number;
	readonly up?: number;
	readonly ahead?: number;
	/** Nose down is up from 0; then to its left; then its left side up. */
	readonly pitch?: number;
	readonly yaw?: number;
	readonly roll?: number;
}

/** Where a foot is, from where it stands: turned about the model's own middle, then moved (m). */
export interface FootPlace {
	readonly x?: number;
	readonly z?: number;
	readonly up?: number;
	/** Radians, to its left. */
	readonly yaw?: number;
	/** Off the ground, how far its toe and its spur hang, radians. */
	readonly hang?: number;
}

export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
export const clamp = (k: number) => Math.min(1, Math.max(0, k));
export const smooth = (k: number) => clamp(k) ** 2 * (3 - 2 * clamp(k));
/** 0 until `from`, 1 after `to`, eased between. */
export const step = (k: number, from: number, to: number) => smooth((k - from) / (to - from));
/** Up at `on`, down at `off`, each in `ease`. */
export const held = (k: number, on: number, off: number, ease: number) =>
	step(k, on, on + ease) * (1 - step(k, off - ease, off));

/** A way across the ground: how far along it at `k` (0 to 1) and how many footfalls it takes. */
export interface Gait {
	readonly go: (k: number) => { readonly ahead: number; readonly turned: number };
	readonly steps: number;
	/** How much of a step a foot is in the air, and how high it goes (m). */
	readonly air: number;
	readonly high: number;
}
/**
 * The feet of something going along `gait`: each comes down where the body will be over it
 * halfway through its stand, and stays there until its next step, so it cannot slide.
 */
export function feetOf({ go, steps, air, high }: Gait, k: number): Record<Side, FootPlace> {
	const now = go(k);
	const foot = (late: 0 | 1): FootPlace => {
		// This foot's steps are every other one; each lifts at `lift(n)` and lands `air` later.
		const lift = (n: number) => (2 * n + late + 1 - air) / (steps + 1);
		const land = (n: number) => lift(n) + air / (steps + 1);
		const count = Math.ceil((steps - late) / 2);
		const mark = (n: number) =>
			n < 0 ? go(0) : n >= count - 1 ? go(1) : go((land(n) + lift(n + 1)) / 2);
		let n = -1;
		while (n + 1 < count && k >= lift(n + 1)) n++;
		const over = n < 0 ? 1 : clamp((k - lift(n)) / (land(n) - lift(n)));
		const [from, to] = [mark(n - 1), mark(n)];
		const e = smooth(over);
		const at = { ahead: mix(from.ahead, to.ahead, e), turned: mix(from.turned, to.turned, e) };
		// As the body, that has moved and turned meanwhile, has it.
		const by = at.turned - now.turned;
		const gone = at.ahead - now.ahead;
		return {
			x: gone * Math.sin(-now.turned),
			z: gone * Math.cos(now.turned),
			yaw: by,
			up: high * Math.sin(Math.PI * over),
			hang: 0.22 * Math.sin(Math.PI * over) ** 2
		};
	};
	return { L: foot(0), R: foot(1) };
}

/** Easing into a walk and out of it, and flat out between. */
export const pace = (k: number, ease: number) => {
	const v = 1 / (1 - ease);
	if (k < ease) return (v * k * k) / (2 * ease);
	if (k > 1 - ease) return 1 - (v * (1 - k) ** 2) / (2 * ease);
	return v * (k - ease / 2);
};

export const spun = (v: Vector3, q: Quaternion) => v.rotateByQuaternionToRef(q, new Vector3());
/** The turn about `axis` that takes `from` to `to`, both square to it. */
export const between = (axis: Vector3, from: Vector3, to: Vector3) =>
	Math.atan2(Vector3.Dot(axis, Vector3.Cross(from, to)), Vector3.Dot(from, to));
/** The part of `v` square to `axis`. */
export const across = (v: Vector3, axis: Vector3) => v.subtract(axis.scale(Vector3.Dot(v, axis)));
/** The least `x` with `a cos x + b sin x = c`, or the nearest it comes. */
export function least(a: number, b: number, c: number): number {
	const middle = Math.atan2(b, a);
	const off = Math.acos(Math.min(1, Math.max(-1, c / (Math.hypot(a, b) || 1))));
	const [p, q] = [middle + off, middle - off].map((x) => Math.atan2(Math.sin(x), Math.cos(x)));
	return Math.abs(p!) < Math.abs(q!) ? p! : q!;
}
