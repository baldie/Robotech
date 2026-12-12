/**
 * The Destroid Monster's walk and its guns' kick (#927), engine-free: from its
 * pose (core/beacon destroidPose), how high each leg lifts and how far it
 * swings, how the body bobs and sways over the planted foot, and how it rocks
 * back when a round leaves. render/city/destroidView turns these into the
 * three parts' matrices.
 *
 * One footfall every `stride` metres (core/beacon footfell), the legs taking
 * turns: leg A swings through on even strides, leg B on odd ones. The body is
 * highest mid-stride and lowest as a foot comes down, and leans over the leg
 * it stands on.
 *
 * Taste call (pacing): every number here is a guess, not yet seen by David.
 */
import { BEACON, type BeaconTuning, type DestroidPose } from './beacon';

export const GAIT = {
	/** A swinging foot's highest (m) over the street, mid-stride. */
	lift: 1.4,
	/** A leg's swing either side of straight down (radians) at a full stride. */
	swing: 0.28,
	/** The body's dip (m) as each foot comes down. */
	bob: 0.7,
	/** The body's lean (radians) over the planted leg. */
	sway: 0.045,
	/** The body's rock back (radians) as a round leaves. */
	recoil: 0.09,
	/** And its slide back (m). */
	kick: 0.8,
	/** How fast the kick dies away (ms, e-folding). */
	settleMs: 260
} as const;

export interface LegPose {
	/** Metres the foot is lifted off the street. */
	readonly lift: number;
	/** Radians about the hip's side axis: positive carries the foot forward. */
	readonly swing: number;
}

export interface DestroidGait {
	/** Metres the body rides over its standing height (negative, a dip). */
	readonly rise: number;
	/** Radians of lean about its forward axis: positive over leg A's side. */
	readonly sway: number;
	/** Radians rocked back about its side axis by the guns' kick. */
	readonly recoil: number;
	/** Metres slid back by the kick. */
	readonly kick: number;
	readonly legs: readonly [LegPose, LegPose];
}

/** How the Destroid stands and moves at `pose`. */
export function destroidGait(
	pose: DestroidPose,
	t: BeaconTuning = BEACON,
	g: typeof GAIT = GAIT
): DestroidGait {
	const p = pose.walked / t.stride;
	const n = Math.floor(p);
	const f = p - n;
	const w = Math.max(0, Math.min(1, pose.walking));
	// Leg A swings on even strides, B on odd: the swinging leg goes back to front, the other front to back.
	const aSwings = n % 2 === 0;
	const arc = Math.sin(Math.PI * f);
	const swinging: LegPose = { lift: g.lift * arc * w, swing: g.swing * (2 * f - 1) * w };
	const planted: LegPose = { lift: 0, swing: g.swing * (1 - 2 * f) * w };
	const kickK = Number.isFinite(pose.sinceShot) ? Math.exp(-pose.sinceShot / g.settleMs) : 0;
	return {
		// Highest mid-stride, lowest as the foot comes down.
		rise: -g.bob * (1 - arc) * w,
		// Over the planted leg: B's side while A swings.
		sway: g.sway * arc * w * (aSwings ? -1 : 1),
		recoil: g.recoil * kickK,
		kick: g.kick * kickK,
		legs: aSwings ? [swinging, planted] : [planted, swinging]
	};
}
