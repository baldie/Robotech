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

/**
 * The chase seat: the eye sits this far behind the craft along the boom and
 * this far above it along the camera's up. The intro's deck move ends here
 * (core/intro/launch SEAT), so the throw needs no cut.
 */
export const CHASE_BOOM = { back: 32, up: 8 } as const;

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
	const forward = rotateVector(boomOrientation, { x: 0, y: 0, z: 1 });
	const craftUp = rotateVector(pose.orientation, { x: 0, y: 1, z: 0 });
	// The world rolls (#84 = A): the camera's up is the craft's own, squared to
	// the boom, so a roll turns the horizon and the airframe stays upright on screen.
	const dot = craftUp.x * forward.x + craftUp.y * forward.y + craftUp.z * forward.z;
	const projected = {
		x: craftUp.x - dot * forward.x,
		y: craftUp.y - dot * forward.y,
		z: craftUp.z - dot * forward.z
	};
	const length = Math.hypot(projected.x, projected.y, projected.z);
	const up =
		length > 0.00001
			? { x: projected.x / length, y: projected.y / length, z: projected.z / length }
			: craftUp;
	const { x, y, z } = pose.position;
	const { back, up: lift } = CHASE_BOOM;
	return {
		eye: {
			x: x - back * forward.x + lift * up.x,
			y: y - back * forward.y + lift * up.y,
			z: z - back * forward.z + lift * up.z
		},
		target: pose.position,
		up,
		boomOrientation
	};
}
