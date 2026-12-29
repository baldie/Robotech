/**
 * Another player's Guardian or Battloid walking gait (#3646): legs swinging
 * and body bobbing from the drawn poses, matching core/guardian `stepGuardian`
 * and `gait`. Uses linear motion and turning in place (`turnStride`), pauses
 * while airborne (`air`), dashing (`boost`), crouching (`crouch`), or
 * transforming back to Fighter, and eases smoothly between walking and idle on
 * the sender's ticks. Render only reads.
 */
import { heading, type Gait } from '../../core/guardian/guardian';
import { defaultGuardianTuning, tuningAt } from '../../core/guardian/mode';
import { STEP_MS } from '../../core/loop';
import { approach } from '../../core/math';
import type { Pose } from '../../core/net/mp/messages';

const STILL: Gait = { right: 0, left: 0, bob: 0 };
/** Faster than this (m/s) between two drawn poses is a cut (respawn/rejoin), not ground movement. */
const CUT_SPEED = 200;
/** Easing time constant (s) for gait start/stop, matching core/guardian `stepGuardian`. */
const GAIT_EASE = 0.2;

export interface RemoteCraftGait {
	/** The legs' swing and body bob for the drawn pose `pose`. */
	step(pose: Pose): Gait;
}

export function createRemoteCraftGait(): RemoteCraftGait {
	let last: {
		readonly tick: number;
		readonly x: number;
		readonly y: number;
		readonly z: number;
		readonly heading: number;
	} | null = null;
	let stride = 0;
	let gait = 0;
	return {
		step(pose) {
			const h = heading({ x: pose.qx, y: pose.qy, z: pose.qz, w: pose.qw });
			// Back in Fighter at rest: reset gait so the next transform starts clean.
			if (pose.form === 'fighter' && pose.progress <= 0 && pose.stand <= 0) {
				last = { tick: pose.tick, x: pose.x, y: pose.y, z: pose.z, heading: h };
				gait = 0;
				return STILL;
			}
			const dtMs = last ? (pose.tick - last.tick) * STEP_MS : 0;
			const crouch = pose.crouch ?? 0;
			const t = tuningAt(defaultGuardianTuning, pose.stand, pose.park, crouch);
			if (last && dtMs > 0) {
				const dt = dtMs / 1000;
				let vx = (pose.x - last.x) / dt;
				let vz = (pose.z - last.z) / dt;
				const rise = (pose.y - last.y) / dt;
				let turn = Math.atan2(Math.sin(h - last.heading), Math.cos(h - last.heading));
				if (Math.hypot(vx, vz) > CUT_SPEED || Math.abs(rise) > CUT_SPEED) {
					vx = vz = 0;
					turn = 0;
				}
				const walking =
					pose.progress >= 1 &&
					pose.form !== 'fighter' &&
					!pose.air &&
					!pose.boost &&
					crouch === 0 &&
					pose.arms?.threw === undefined &&
					!pose.arms?.reach;
				const pace = Math.hypot(vx, vz) + (Math.abs(turn) / dt) * t.turnStride;
				const cadence = walking ? Math.min(pace / t.strideLength, t.maxCadence) : 0;
				stride += cadence * dt;
				const gaitTarget = walking && pace > 0.5 ? 1 : 0;
				gait = approach(gait, gaitTarget, dtMs, GAIT_EASE);
				if (gait < 1e-4 && gaitTarget === 0) gait = 0;
			}
			last = { tick: pose.tick, x: pose.x, y: pose.y, z: pose.z, heading: h };
			const g = gait * (1 - pose.park);
			if (g <= 1e-6) return STILL;
			const phase = Math.PI * stride;
			const right = t.swing * g * Math.cos(phase);
			return {
				right,
				left: -right,
				bob: t.bob * g * (Math.abs(Math.sin(phase)) - 1)
			};
		}
	};
}
