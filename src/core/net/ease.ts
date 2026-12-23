/**
 * A correction as it is drawn (#2432; multiplayer spec section 4.7): what is
 * left of it (core/net/predict `ease`) added to the pose between two steps.
 * Boot-safe: the page draws every frame through these, corrected or not.
 */
import type { FlightState } from '../flight/model';
import { add, multiply, normalizeQuat, type Vec3 } from '../math';
import type { Ease } from './predict';

export function easePose(pose: FlightState, ease: Ease | null): FlightState {
	if (ease?.body !== 'craft') return pose;
	return {
		...pose,
		position: add(pose.position, ease.offset),
		orientation: normalizeQuat(multiply(ease.turn, pose.orientation))
	};
}

/** The pilot, on foot or sat in the car they drive. */
export function easePilot<P extends { readonly position: Vec3; readonly facing: number }>(
	pilot: P,
	ease: Ease | null
): P {
	if (!ease || ease.body === 'craft') return pilot;
	return {
		...pilot,
		position: add(pilot.position, ease.offset),
		facing: pilot.facing + ease.facing
	};
}
