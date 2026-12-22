/**
 * Another player's landing gear (#2501), worked out from their drawn poses
 * alone: the gear follows core's own rules (core/gear), which read only the
 * craft's speed, its height over the surface below and its form, and the poses
 * already say all three. So no gear state crosses the wire. Stepped in the
 * sender's own ticks, as the pilot's legs are (render/mp/remoteGait).
 *
 * Engine-free. It is what this page draws, never what anyone's run decides:
 * the player's own page has the gear that lands them.
 */
import {
	defaultGearTuning,
	createGear,
	stepGear,
	stowedOutOfFighter,
	type GearState,
	type GearTuning
} from '../../gear/gear';
import { STEP_MS } from '../../loop';
import { rotateVector, type Vec3 } from '../../math';
import type { ParkedCraft, Pose } from './messages';

/** Clearance (m) from a point down to the surface under it: Infinity with none. */
export type HeightOver = (p: Vec3) => number;

/**
 * Slower than this (m/s) a Fighter is on its wheels whatever this page's city
 * has under it (a roof already down here, a lift's shaft): it taxis at 15 at
 * most (gear/landing `taxiSpeed`) and never flies under 40 (flight/model).
 */
const ROLLING = 20;
/** Faster than this (m/s) between two poses is a cut, not flight: a respawn, a rejoin. Boost is 320. */
const CUT_SPEED = 800;

/**
 * The airspeed behind a move of `v` (m/s) along the nose `f`: what the level
 * part of the move says, since the wings' sink is straight down on top of it.
 * Near vertical there is no level part to read, so the share along the nose.
 */
function airspeed(v: Vec3, f: Vec3): number {
	const level = f.x * f.x + f.z * f.z;
	return level > 0.1 ? (v.x * f.x + v.z * f.z) / level : v.x * f.x + v.y * f.y + v.z * f.z;
}

export interface RemoteGear {
	/** The gear at the drawn pose `pose` of their craft, `height` being this page's surfaces. */
	step(pose: Pose, height: HeightOver): GearState;
}

export function createRemoteGear(t: GearTuning = defaultGearTuning): RemoteGear {
	let last: Pose | null = null;
	let gear: GearState | null = null;
	/** Its speed has not been seen yet: the first one sets the gear where it belongs, with no swing. */
	let fresh = true;
	const start = (pose: Pose, height: HeightOver) => {
		fresh = true;
		return stowedOutOfFighter(createGear(Infinity, height(pose), t), pose);
	};
	return {
		step(pose, height) {
			const ticks = last ? pose.tick - last.tick : 0;
			const from = last;
			last = pose;
			if (!gear || !from) return (gear = start(pose, height));
			// A held stall, or a rejoin's earlier ticks: no time has passed to move it.
			if (!(ticks > 0)) return gear;
			const dtMs = ticks * STEP_MS;
			const per = 1000 / dtMs;
			const v = {
				x: (pose.x - from.x) * per,
				y: (pose.y - from.y) * per,
				z: (pose.z - from.z) * per
			};
			const actual = Math.hypot(v.x, v.y, v.z);
			if (actual > CUT_SPEED) return (gear = start(pose, height));
			const nose = rotateVector(
				{ x: pose.qx, y: pose.qy, z: pose.qz, w: pose.qw },
				{ x: 0, y: 0, z: 1 }
			);
			const fighter = pose.form === 'fighter' && pose.progress <= 0 && pose.stand <= 0;
			const over = fighter && actual < ROLLING ? 0 : height(pose);
			// Seen for the first time: already up or down, as its own page has long had it. From up,
			// so a fast pass skimming the street is not taken for one on its wheels (#2271).
			const was = fresh ? { down: false, extension: 0 } : gear;
			const next = stepGear(was, airspeed(v, nose), over, dtMs, t, actual);
			const settled = fresh ? { down: next.down, extension: next.down ? 1 : 0 } : next;
			fresh = false;
			return (gear = stowedOutOfFighter(settled, pose));
		}
	};
}

/**
 * The gear of a craft its pilot left parked (#1737): a Fighter is only ever
 * left stopped on its wheels (core/onfoot `canExit`), so down; any other form
 * stands on its feet, its gear away.
 */
export function parkedGear(craft: Pick<ParkedCraft, 'form' | 'progress' | 'stand'>): GearState {
	return stowedOutOfFighter({ down: true, extension: 1 }, craft);
}
