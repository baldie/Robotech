import { rotateVector, type Quat, type Vec3 } from '../math';

/**
 * Riding the intruder's thruster wake (#267): in the chase, tucked in behind
 * its tail, the fighter gains a little speed, the speed motes stretch, the
 * engine note lifts and the model shivers. Never announced. Engine-free: where
 * the wake lies, how it ramps, what it adds; the sound, plumes, motes and the
 * shiver are drawn where they already are.
 *
 * Options > Experimental > Slipstream (`?slipstream=on`, the debug word).
 * Invented: wake turbulence in vacuum is game feel, not physics.
 */

/** Off by default: on only with the Options toggle or `?slipstream=on`. */
export function pickSlipstream(search: string): boolean {
	const raw = new URLSearchParams(search).get('slipstream')?.trim().toLowerCase();
	return raw === 'on' || raw === '1' || raw === 'true';
}

export interface SlipstreamTuning {
	/** How far behind the tail the wake reaches, metres. */
	readonly length: number;
	/** The cone's half angle off the tail's line, degrees (about 12 degrees of its tail). */
	readonly halfAngleDeg: number;
	/** Closer than this the bonus fades out, so the player does not overshoot, metres. */
	readonly fadeInside: number;
	/** Top speed gained, as a share of the target speed. */
	readonly bonus: number;
	/** Seconds from the cone's edge to the full wake. */
	readonly rampSeconds: number;
	/** Seconds from the full wake back to none once out of the cone. */
	readonly fadeSeconds: number;
	/** The motes' streaks are this much longer at the full wake (1 + stretch). */
	readonly stretch: number;
	/** Engine demand added at the full wake (core/exhaust thrust, 0-1). */
	readonly thrustLift: number;
	/** The model's roll shiver at the full wake, radians, and its rate, hertz. */
	readonly shiverRad: number;
	readonly shiverHz: number;
}

export const SLIPSTREAM: SlipstreamTuning = {
	length: 120,
	halfAngleDeg: 12,
	fadeInside: 40,
	bonus: 0.15,
	rampSeconds: 1,
	fadeSeconds: 0.5,
	stretch: 0.8,
	thrustLift: 0.12,
	shiverRad: 0.012,
	shiverHz: 23
};

interface Pose {
	readonly position: Vec3;
	readonly orientation: Quat;
}

/**
 * How deep in the intruder's wake `craft` sits, 0 to 1: nothing outside the
 * cone behind its tail, full from `fadeInside` out to its far end, and
 * thinning linearly to nothing at its tail.
 */
export function inWake(craft: Vec3, intruder: Pose, tuning: SlipstreamTuning = SLIPSTREAM): number {
	const forward = rotateVector(intruder.orientation, { x: 0, y: 0, z: 1 });
	const x = craft.x - intruder.position.x;
	const y = craft.y - intruder.position.y;
	const z = craft.z - intruder.position.z;
	const behind = -(x * forward.x + y * forward.y + z * forward.z);
	if (behind <= 0 || behind > tuning.length) return 0;
	// The craft's distance off the tail's line, against the cone's radius there.
	const along = Math.hypot(x, y, z);
	const off = Math.sqrt(Math.max(0, along * along - behind * behind));
	if (off > behind * Math.tan((tuning.halfAngleDeg * Math.PI) / 180)) return 0;
	return Math.min(1, behind / tuning.fadeInside);
}

/** The wake held a step on: up over `rampSeconds`, down over `fadeSeconds`. */
export function stepWake(
	held: number,
	target: number,
	dtMs: number,
	tuning: SlipstreamTuning = SLIPSTREAM
): number {
	if (held < target) return Math.min(target, held + dtMs / 1000 / tuning.rampSeconds);
	return Math.max(target, held - dtMs / 1000 / tuning.fadeSeconds);
}

/** The speed gained, as a share of the target speed. */
export function speedBonus(wake: number, tuning: SlipstreamTuning = SLIPSTREAM): number {
	return wake * tuning.bonus;
}

/** The roll shiver to add to the model's lean, radians: two beats, never a clean sine. */
export function wakeShiver(
	wake: number,
	clockMs: number,
	tuning: SlipstreamTuning = SLIPSTREAM
): number {
	if (wake <= 0) return 0;
	const t = (clockMs / 1000) * tuning.shiverHz * 2 * Math.PI;
	return wake * tuning.shiverRad * (0.65 * Math.sin(t) + 0.35 * Math.sin(t * 1.618 + 1));
}

/** The motes' streak multiplier at `wake`; as shipped (1) under reduced motion. */
export function stretchedBy(
	wake: number,
	reducedMotion: boolean,
	tuning: SlipstreamTuning = SLIPSTREAM
): number {
	return reducedMotion ? 1 : 1 + wake * tuning.stretch;
}
