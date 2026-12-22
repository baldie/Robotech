import type { ChaseView } from '../camera/chase';
import { cross, decay, length, sub } from '../math';

/** A decaying camera jolt. Amplitude in metres of aim offset, time in ms. */
export interface Shake {
	amplitude: number;
	time: number;
}

/** Below this the shake is invisible at the chase distance, so it stops. */
export const REST = 0.01;

export function createShake(): Shake {
	return { amplitude: 0, time: 0 };
}

/** Starts or strengthens a shake. Overlapping hits keep the stronger, not the sum. */
export function kick(shake: Shake, amplitude: number): Shake {
	return { ...shake, amplitude: Math.max(shake.amplitude, amplitude) };
}

/**
 * How much of a camera shake a player who asks for reduced motion sees (#1435):
 * a quarter, as the boom's and the foot shake's own reduced tunings were. Applied
 * once, where a shake meets the view, so every jolt that reaches the camera is
 * covered, whoever kicked it.
 */
export const REDUCED_MOTION_SHAKE = 0.25;

/** The shake as the view applies it: quartered under reduced motion. */
export function calmed(shake: Shake, reducedMotion: boolean): Shake {
	return reducedMotion && shake.amplitude > 0
		? { ...shake, amplitude: shake.amplitude * REDUCED_MOTION_SHAKE }
		: shake;
}

export function settle(shake: Shake, dtMs: number, decaySeconds: number): Shake {
	if (shake.amplitude === 0) return shake;
	const amplitude = shake.amplitude * decay(dtMs, decaySeconds);
	return { amplitude: amplitude < REST ? 0 : amplitude, time: shake.time + dtMs };
}

/**
 * Offsets the camera's aim point across the view. Moving the aim and not the
 * eye makes it an angular jolt, which reads as an impact; moving both would
 * read as the whole world sliding. Two incommensurate sines per axis (about
 * 11 and 18 Hz) stand in for noise and stay deterministic.
 */
export function shakeView<V extends ChaseView>(shake: Shake, view: V): V {
	if (shake.amplitude === 0) return view;
	const t = shake.time;
	const a = shake.amplitude * Math.SQRT1_2;
	const across = a * (0.6 * Math.sin(t * 0.071 + 1.3) + 0.4 * Math.sin(t * 0.113 + 0.4));
	const lift = a * (0.6 * Math.sin(t * 0.083 + 2.1) + 0.4 * Math.sin(t * 0.127 + 5.2));
	const { up } = view;
	// right = up x forward, normalised.
	const r = cross(up, sub(view.target, view.eye));
	const size = length(r) || 1;
	return {
		...view,
		target: {
			x: view.target.x + (r.x / size) * across + up.x * lift,
			y: view.target.y + (r.y / size) * across + up.y * lift,
			z: view.target.z + (r.z / size) * across + up.z * lift
		}
	};
}
