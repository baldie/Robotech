import type { ChaseView } from '../camera/chase';

/** A decaying camera jolt. Amplitude in metres of aim offset, time in ms. */
export interface Shake {
	amplitude: number;
	time: number;
}

/** Below this the shake is invisible at the chase distance, so it stops. */
const REST = 0.01;

export function createShake(): Shake {
	return { amplitude: 0, time: 0 };
}

/** Starts or strengthens a shake. Overlapping hits keep the stronger, not the sum. */
export function kick(shake: Shake, amplitude: number): Shake {
	return { ...shake, amplitude: Math.max(shake.amplitude, amplitude) };
}

export function settle(shake: Shake, dtMs: number, decaySeconds: number): Shake {
	if (shake.amplitude === 0) return shake;
	const amplitude = shake.amplitude * Math.exp(-dtMs / (decaySeconds * 1000));
	return { amplitude: amplitude < REST ? 0 : amplitude, time: shake.time + dtMs };
}

/**
 * Offsets the camera's aim point across the view. Moving the aim and not the
 * eye makes it an angular jolt, which reads as an impact; moving both would
 * read as the whole world sliding. Two incommensurate sines per axis (about
 * 11 and 18 Hz) stand in for noise and stay deterministic.
 */
export function shakeView(shake: Shake, view: ChaseView): ChaseView {
	if (shake.amplitude === 0) return view;
	const t = shake.time;
	const a = shake.amplitude * Math.SQRT1_2;
	const across = a * (0.6 * Math.sin(t * 0.071 + 1.3) + 0.4 * Math.sin(t * 0.113 + 0.4));
	const lift = a * (0.6 * Math.sin(t * 0.083 + 2.1) + 0.4 * Math.sin(t * 0.127 + 5.2));
	const f = {
		x: view.target.x - view.eye.x,
		y: view.target.y - view.eye.y,
		z: view.target.z - view.eye.z
	};
	const { up } = view;
	// right = up x forward, normalised.
	const r = { x: up.y * f.z - up.z * f.y, y: up.z * f.x - up.x * f.z, z: up.x * f.y - up.y * f.x };
	const length = Math.hypot(r.x, r.y, r.z) || 1;
	return {
		...view,
		target: {
			x: view.target.x + (r.x / length) * across + up.x * lift,
			y: view.target.y + (r.y / length) * across + up.y * lift,
			z: view.target.z + (r.z / length) * across + up.z * lift
		}
	};
}
