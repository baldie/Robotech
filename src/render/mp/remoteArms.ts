/**
 * Another player's Battloid's arms (#3006), from its drawn poses: at ease while
 * it stands idle (#2885), under the car it holds and through the throw (#2843,
 * #2886), and both hands on the gun as it fires (#4077), by the same functions its own page's are posed by. The easing runs
 * on the sender's ticks, as the pilot's legs do (./remoteGait). Render only
 * reads.
 */
import { STEP_MS } from '../../core/loop';
import { armReach } from '../../core/net/mp/arms';
import type { Pose } from '../../core/net/mp/messages';
import { ARMS_OUT, easedRest, stepArmRest, type ArmRest } from '../armRest';
import { aimPose, NO_AIM, pickTakeAim, stepTakeAim, type AimPose, type TakeAim } from '../takeAim';
import type { ArmReach } from '../transform';

/** What render/transform poses the arms by. */
export interface ArmPose {
	/** 0 the clip's own pose .. 1 at ease (#2885), eased. */
	readonly rest: number;
	readonly reach: ArmReach | null;
	/** Both hands on the gun, pointed where its rounds go (#4077). */
	readonly aim?: AimPose | null;
}

/** A Battloid left parked: nobody in it to move them. */
export const AT_EASE: ArmPose = { rest: 1, reach: null };

export interface RemoteArms {
	/** The arms at the drawn pose; null as the clip has them. */
	step(pose: Pose): ArmPose | null;
}

/** `search` is the page's own, for `?takeaim=off`. */
export function createRemoteArms(search = globalThis.location?.search ?? ''): RemoteArms {
	const takesAim = pickTakeAim(search);
	let taken: TakeAim = NO_AIM;
	let last: { readonly tick: number; readonly fired: number } | null = null;
	let rest: ArmRest = ARMS_OUT;
	return {
		step(pose) {
			const idle = pose.arms?.idle ?? false;
			const fired = pose.arms?.fired ?? last?.fired ?? 0;
			// First seen standing idle, it has stood so already.
			rest = last
				? stepArmRest(rest, {
						idle,
						fired: fired > last.fired,
						dtMs: (pose.tick - last.tick) * STEP_MS
					})
				: { ...ARMS_OUT, amount: idle ? 1 : 0 };
			const dtMs = last ? (pose.tick - last.tick) * STEP_MS : 0;
			const { carry, threw, reach: reaching, aim: point } = pose.arms ?? {};
			taken = takesAim
				? stepTakeAim(taken, {
						ready:
							pose.form === 'battloid' &&
							pose.stand >= 1 &&
							!reaching &&
							!carry &&
							threw === undefined,
						still: idle,
						rounds: last ? Math.max(0, fired - last.fired) : 0,
						dtMs
					})
				: NO_AIM;
			const aim = aimPose(taken, point ?? null, dtMs);
			last = { tick: pose.tick, fired };
			const eased = easedRest(rest);
			const reach = armReach(pose);
			return eased > 0 || reach || aim ? { rest: eased, reach, aim } : null;
		}
	};
}
