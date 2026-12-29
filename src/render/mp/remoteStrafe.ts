/**
 * Another player's Battloid's airborne sideways leg pose (#3657), worked out
 * from its drawn poses and this page's surfaces: sideways velocity comes from
 * the pose's motion across the sender's fixed ticks, projected onto the craft's
 * right axis, and airborne state from height clearance over the ground below
 * (falling back to vertical velocity when no surface height is provided). No
 * animation frame crosses the wire, and render only reads.
 */
import { defaultGuardianTuning, tuningAt } from '../../core/guardian/mode';
import { STEP_MS } from '../../core/loop';
import { rotateVector } from '../../core/math';
import type { Pose } from '../../core/net/mp/messages';
import type { HeightOver } from '../../core/net/mp/remoteGear';
import { airStrafeTarget, stepAirStrafe } from '../airStrafe';

/** Clearance above `footHeight` (m) past which a Battloid is off the ground. */
const CLEAR = 0.6;
/** Height above `footHeight` (m) that is unambiguously airborne even at hop apex (`vy ~ 0`). */
const HIGH = 3.5;
/** Vertical speed (m/s) that marks airborne movement. */
const LIFT_VY = 1.2;
/** Ticks to bridge the brief `vy ~ 0` apex when no surface height callback is provided. */
const APEX_BRIDGE = 10;
/** Faster than this (m/s) between poses is a cut (respawn / rejoin), not movement. */
const CUT_SPEED = 200;
/** Longer than this (ms) without poses is a stall or rejoin: reset. */
const CUT_MS = 1000;

export interface RemoteStrafe {
	/** Eased airborne strafe amount in [-1, 1] (+ right, - left) for `pose`. */
	step(pose: Pose, height?: HeightOver | null): number;
}

export function createRemoteStrafe(): RemoteStrafe {
	let last: Pose | null = null;
	let strafe = 0;
	let airborne = false;
	let apexTicks = 0;
	return {
		step(pose, height = null) {
			const from = last;
			last = pose;
			if (!from) return strafe;
			const ticks = pose.tick - from.tick;
			if (!(ticks > 0)) return strafe;
			const dtMs = ticks * STEP_MS;
			if (dtMs > CUT_MS) {
				strafe = 0;
				airborne = false;
				apexTicks = 0;
				return 0;
			}
			const dt = dtMs / 1000;
			const vx = (pose.x - from.x) / dt;
			const vy = (pose.y - from.y) / dt;
			const vz = (pose.z - from.z) / dt;
			if (Math.hypot(vx, vy, vz) > CUT_SPEED) {
				strafe = 0;
				airborne = false;
				apexTicks = 0;
				return 0;
			}
			if (pose.stand <= 0.5 || pose.arms?.idle) {
				airborne = false;
				apexTicks = 0;
				strafe = stepAirStrafe(strafe, 0, dtMs, true);
				return strafe;
			}
			const footHeight = tuningAt(defaultGuardianTuning, pose.stand, pose.park).footHeight;
			if (height) {
				const over = height(pose) - footHeight;
				if (over <= CLEAR) airborne = false;
				else if (Math.abs(vy) > LIFT_VY || over > HIGH) airborne = true;
			} else {
				if (Math.abs(vy) > LIFT_VY) {
					airborne = true;
					apexTicks = APEX_BRIDGE;
				} else if (apexTicks > 0) {
					apexTicks = Math.max(0, apexTicks - ticks);
					airborne = apexTicks > 0;
				} else {
					airborne = false;
				}
			}
			const right = rotateVector(
				{ x: pose.qx, y: pose.qy, z: pose.qz, w: pose.qw },
				{ x: 1, y: 0, z: 0 }
			);
			const side = vx * right.x + vz * right.z;
			const target = airStrafeTarget(side, airborne);
			strafe = stepAirStrafe(strafe, target, dtMs, !airborne);
			return strafe;
		}
	};
}
