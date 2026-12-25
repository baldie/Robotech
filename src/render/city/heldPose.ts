/**
 * An item held in a fist, as an instance (#927, core/depot/carry
 * carriedBeacon): turned about its own y, then its own x, before the yaw.
 * The own pilot's (./strikeView) and another player's (render/mp/remoteHeld).
 */
import { Matrix } from '@babylonjs/core/Maths/math';

export interface HeldPose {
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly yaw: number;
	readonly spin?: number;
	readonly tip?: number;
}

const a = new Matrix();
const b = new Matrix();
const c = new Matrix();

/** `h`'s matrix into `out` slot `n`. */
export function heldMatrix(h: HeldPose, out: Float32Array, n: number): void {
	Matrix.RotationYToRef(h.spin ?? 0, a);
	Matrix.RotationXToRef(h.tip ?? 0, b);
	a.multiplyToRef(b, c);
	Matrix.RotationYToRef(h.yaw, a);
	c.multiplyToRef(a, b);
	b.setTranslationFromFloats(h.x, h.y, h.z);
	b.copyToArray(out, n * 16);
}
