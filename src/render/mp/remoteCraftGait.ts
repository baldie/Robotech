/**
 * Another player's Guardian or Battloid walking gait (#3646): legs swinging
 * and body bobbing from the drawn poses, matching core/guardian `stepGuardian`
 * and `gait`. Render only reads.
 */
import type { Gait } from '../../core/guardian/guardian';
import type { Pose } from '../../core/net/mp/messages';

const STILL: Gait = { right: 0, left: 0, bob: 0 };

export interface RemoteCraftGait {
	/** The legs' swing and body bob for the drawn pose `pose`. */
	step(pose: Pose): Gait;
}

/** Typed stub for test-first (#3646). */
export function createRemoteCraftGait(): RemoteCraftGait {
	return {
		step: () => STILL
	};
}
