import type { FlightState } from '../flight/model';
import { decay, dot, rotateVector, slerp, type Quat, type Vec3 } from '../math';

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
	/**
	 * How far the lens is zoomed in: the field of view is the scene's own
	 * divided by this. Absent is 1. Only the arrival's hold sets it (#343).
	 */
	zoom?: number;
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
	const remaining = decay(dtMs, lagSeconds);
	const boomOrientation = previous
		? slerp(pose.orientation, previous.boomOrientation, remaining, Math.PI / 20)
		: pose.orientation;
	const forward = rotateVector(boomOrientation, { x: 0, y: 0, z: 1 });
	const craftUp = rotateVector(pose.orientation, { x: 0, y: 1, z: 0 });
	// The world rolls (#84 = A): the camera's up is the craft's own, squared to
	// the boom, so a roll turns the horizon and the airframe stays upright on screen.
	const along = dot(craftUp, forward);
	const projected = {
		x: craftUp.x - along * forward.x,
		y: craftUp.y - along * forward.y,
		z: craftUp.z - along * forward.z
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
