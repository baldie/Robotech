import { rotateVector, type FlightState, type Quat, type Vec3 } from '../flight/model';

function slerp(a: Quat, b: Quat, fraction: number, maxArc = Math.PI): Quat {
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

export function interpolatePose(
	previous: FlightState,
	current: FlightState,
	alpha: number
): FlightState {
	const a = previous.position;
	const b = current.position;
	return {
		position: {
			x: a.x + (b.x - a.x) * alpha,
			y: a.y + (b.y - a.y) * alpha,
			z: a.z + (b.z - a.z) * alpha
		},
		orientation: slerp(previous.orientation, current.orientation, alpha),
		speed: previous.speed + (current.speed - previous.speed) * alpha
	};
}

export interface ChaseView {
	eye: Vec3;
	target: Vec3;
	up: Vec3;
	boomOrientation: Quat;
}

export function chaseCamera(
	pose: FlightState,
	previous: ChaseView | null,
	dtMs: number,
	lagSeconds: number
): ChaseView {
	// Damp the boom around the ship. Translating the ship always translates the camera
	// immediately, preserving framing even at full boost.
	// Limit the initial arc before damping. This bounds framing through high-rate loops
	// and preserves the exponential response when a display frame is subdivided.
	const remaining = lagSeconds <= 0 ? 0 : Math.exp(-dtMs / (lagSeconds * 1000));
	const boomOrientation = previous
		? slerp(pose.orientation, previous.boomOrientation, remaining, Math.PI / 20)
		: pose.orientation;
	const offset = rotateVector(boomOrientation, { x: 0, y: 8, z: -32 });
	const look = rotateVector(pose.orientation, { x: 0, y: 0, z: 20 });
	const { x, y, z } = pose.position;
	return {
		eye: { x: x + offset.x, y: y + offset.y, z: z + offset.z },
		target: { x: x + look.x, y: y + look.y, z: z + look.z },
		up: rotateVector(pose.orientation, { x: 0, y: 1, z: 0 }),
		boomOrientation
	};
}
