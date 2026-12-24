/**
 * Another player's Battloid's arms on the wire (#3006), and between two poses.
 */
import type { Vec3 } from '../../math';
import type { ThrowArm } from '../../guardian/carThrow';
import type { Pose, PoseArms } from './messages';

/** `b`'s arms, `agoMs` before it, `t` of the way there from `a`. */
export function blendArms(
	_a: PoseArms | undefined,
	b: PoseArms | undefined,
	_t: number,
	_agoMs: number
): PoseArms | undefined {
	return b;
}

/** What render poses the left arm by at `pose`: under the car, or following through. Null for neither. */
export function armReach(
	_pose: Pose
): (Omit<ThrowArm, 'hand'> & { readonly target: Vec3; readonly lean: 0 }) | null {
	return null;
}
