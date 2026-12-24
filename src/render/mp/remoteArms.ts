/**
 * Another player's Battloid's arms (#3006), from its drawn poses.
 */
import type { Pose } from '../../core/net/mp/messages';
import type { ArmReach } from '../transform';

/** What render/transform poses the arms by. */
export interface ArmPose {
	/** 0 the clip's own pose .. 1 at ease (#2885), eased. */
	readonly rest: number;
	readonly reach: ArmReach | null;
}

export interface RemoteArms {
	/** The arms at the drawn pose; null as the clip has them. */
	step(pose: Pose): ArmPose | null;
}

export function createRemoteArms(): RemoteArms {
	return { step: () => null };
}
