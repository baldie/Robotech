/**
 * Another player's Guardian or Battloid walking gait (#3646): legs swinging
 * and body bobbing from the drawn poses, matching core/guardian `stepGuardian`
 * and `gait`. Uses linear motion and turning in place (`turnStride`), pauses
 * while airborne (`air`), dashing (`boost`), crouching (`crouch`), or
 * transforming back to Fighter, and eases smoothly between walking and idle on
 * the sender's ticks. The way the legs step and the body's lean (#4078) come
 * from the same motion by the player's own rules (../weight), and so do its
 * landing and its slide (#4079, ../battloidMoves); a blow it rocks from is the
 * last on its shield (`Pose.struck`). Render only reads.
 */
import { heading, type Gait } from '../../core/guardian/guardian';
import { defaultGuardianTuning, tuningAt } from '../../core/guardian/mode';
import { STEP_MS } from '../../core/loop';
import { approach } from '../../core/math';
import type { Pose } from '../../core/net/mp/messages';
import { answeredGait, blowFrom, stepMoves, UNMOVED } from '../battloidMoves';
import { plantedAmount, stepPlanted } from '../plantedFeet';
import { carriedGait, stepWeight, UPRIGHT, type CarriedGait } from '../weight';

const STILL: Gait = { right: 0, left: 0, bob: 0 };
/** Faster than this (m/s) between two drawn poses is a cut (respawn/rejoin), not ground movement. */
const CUT_SPEED = 200;
/** Easing time constant (s) for gait start/stop, matching core/guardian `stepGuardian`. */
const GAIT_EASE = 0.2;

export interface RemoteCraftGait {
	/** The legs' swing and body bob for the drawn pose `pose`. */
	step(pose: Pose): CarriedGait;
}

/**
 * `weighs` false (`?weight=off`, #4078): upright, and walking ahead whichever way it goes.
 * `answers` false (`?battloidmoves=off`, #4079): nothing that happens to it moves its body.
 */
export function createRemoteCraftGait(weighs = true, answers = true): RemoteCraftGait {
	let last: {
		readonly tick: number;
		readonly x: number;
		readonly y: number;
		readonly z: number;
		readonly heading: number;
	} | null = null;
	let stride = 0;
	let gait = 0;
	let weight = UPRIGHT;
	let moves = UNMOVED;
	/** How much of the ground its legs have found (#4347); null before its first pose. */
	let found: number | null = null;
	/** How fast it was coming down when last seen in the air, m/s; 0 on its feet. */
	let falling = 0;
	/** When the last blow it has rocked from was; undefined before its first pose, whose blow is old news. */
	let struckAt: number | null | undefined;
	return {
		step(pose) {
			const h = heading({ x: pose.qx, y: pose.qy, z: pose.qz, w: pose.qw });
			// Back in Fighter at rest: reset gait so the next transform starts clean.
			if (pose.form === 'fighter' && pose.progress <= 0 && pose.stand <= 0) {
				last = { tick: pose.tick, x: pose.x, y: pose.y, z: pose.z, heading: h };
				gait = 0;
				weight = UPRIGHT;
				moves = UNMOVED;
				found = null;
				falling = 0;
				struckAt = pose.struck?.atMs ?? null;
				return STILL;
			}
			const dtMs = last ? (pose.tick - last.tick) * STEP_MS : 0;
			if (struckAt === undefined) struckAt = pose.struck?.atMs ?? null;
			const crouch = pose.crouch ?? 0;
			const t = tuningAt(defaultGuardianTuning, pose.stand, pose.park, crouch);
			found = stepPlanted(found, {
				grounded: !pose.air,
				progress: pose.progress,
				stand: pose.stand,
				boost: !!pose.boost,
				dtMs
			});
			if (last && dtMs > 0) {
				const dt = dtMs / 1000;
				let vx = (pose.x - last.x) / dt;
				let vz = (pose.z - last.z) / dt;
				const rise = (pose.y - last.y) / dt;
				let turn = Math.atan2(Math.sin(h - last.heading), Math.cos(h - last.heading));
				const cut = Math.hypot(vx, vz) > CUT_SPEED || Math.abs(rise) > CUT_SPEED;
				if (cut) {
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
				// Along and across its heading, as core's own speeds are.
				const ahead = vx * Math.sin(h) + vz * Math.cos(h);
				const side = vx * Math.cos(h) - vz * Math.sin(h);
				const holds = !!pose.arms?.reach || !!pose.arms?.carry || pose.arms?.threw !== undefined;
				if (weighs)
					weight = stepWeight(weight, {
						ahead,
						side,
						walk: gait,
						stand: pose.stand,
						grounded: !pose.air,
						boost: !!pose.boost,
						busy: pose.form === 'fighter' || pose.progress < 1 || crouch > 0 || holds,
						dtMs
					});
				if (answers) {
					const { struck } = pose;
					const fresh = struck && struck.atMs !== struckAt ? struck : null;
					struckAt = struck?.atMs ?? null;
					moves = stepMoves(moves, {
						ahead,
						side,
						stand: pose.stand,
						battloid: pose.form === 'battloid',
						grounded: !pose.air,
						landed: pose.air || cut ? 0 : falling,
						blow: fresh && blowFrom(fresh, h),
						walk: gait * (1 - pose.park),
						busy: holds,
						dtMs
					});
					falling = pose.air && !cut ? Math.max(0, -rise) : 0;
				}
			}
			last = { tick: pose.tick, x: pose.x, y: pose.y, z: pose.z, heading: h };
			const g = gait * (1 - pose.park);
			const stood = { stand: pose.stand, crouch, walk: g, grounded: !pose.air, downMs: null };
			const planted = plantedAmount(found, Math.max(g, weight.skim), pose.stand);
			const carried = (gaitNow: Gait, amount: number) =>
				answeredGait(
					{
						...carriedGait(gaitNow, stride, amount, pose.stand, weight),
						...(planted > 0 && { planted })
					},
					moves,
					stood
				);
			if (g <= 1e-6) return carried(STILL, 0);
			const phase = Math.PI * stride;
			const right = t.swing * g * Math.cos(phase);
			const walk = { right, left: -right, bob: t.bob * g * (Math.abs(Math.sin(phase)) - 1) };
			return carried(walk, g);
		}
	};
}
