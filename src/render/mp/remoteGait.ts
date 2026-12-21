/**
 * Another player's pilot on foot, its legs (#2348). Stub: standing still, as
 * the remote pilot is drawn today.
 */
import type { Pose } from '../../core/net/mp/messages';
import type { PilotPose } from '../city/pilotView';

export interface RemoteGait {
	/** The view's pose for the drawn pose `pose`: where it is, and what its legs do. */
	step(pose: Pose): PilotPose;
}

export function createRemoteGait(): RemoteGait {
	return {
		step(pose) {
			const facing = 2 * Math.atan2(pose.qy, pose.qw);
			return {
				x: pose.x,
				y: pose.y,
				z: pose.z,
				facing,
				stride: 0,
				gait: 0,
				crouch: 0,
				air: 0,
				vy: 0,
				moving: 0,
				travel: 0,
				pace: 0,
				idle: 0,
				floor: pose.y
			};
		}
	};
}
