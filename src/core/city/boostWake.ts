import type { Vec3 } from '../math';

/**
 * The boost wake (#2403): a low full-boost pass down a Macross City street
 * blows the windows out behind the fighter, a beat after it passes, in a
 * line that chases it down the block. Invented, not canon: the pressure wake
 * of a supersonic VF-1 in the SDF-1's hold.
 *
 * Core decides where and when, on the fixed tick: while the fighter is on the
 * afterburner under the roofline, each step lays wake points along the path
 * it just flew, each due a seeded 0.25 to 0.4 s later on the run's clock. A
 * point whose time has come is said in the step (`RunStep.boostWake`), and
 * the city's glass breaks there at the `wake` cause (city/glass), the panes
 * either side and below the height it was laid at. Render and sound only
 * read it: the glass's own break, shards and tinkle.
 *
 * Off by default: Options > Experimental > Boost wake (`?boostwake=on`).
 */

/** The tuning, one place. Taste call (pacing): every number here is a guess. */
export const BOOST_WAKE = {
	/** Highest (m) over the street under it a pass still leaves a wake: under the roofline. */
	ceiling: 30,
	/** Lowest (m) over the street: a fighter rolling on its wheels leaves none. */
	floor: 1.5,
	/** A point breaks this long (ms) after the fighter passed it, seeded between the two. */
	delayMs: [250, 400] as const,
	/** Metres of flown path between two wake points. */
	spacing: 6,
	/** Points laid in one step, at most: a jump in position never floods the glass. */
	perStep: 2,
	/** Points waiting, at most: the oldest are dropped past it. */
	queued: 48
} as const;

export type BoostWakeTuning = typeof BOOST_WAKE;

/** A wake point laid: where, and when (run clock, ms) the glass there breaks. */
export interface WakePoint {
	readonly at: Vec3;
	readonly due: number;
}

/** The run's wake (`Run.boostWake`): plain data, on the run's record. */
export interface BoostWakeState {
	/** Points laid and not yet due, oldest first. */
	readonly pending: readonly WakePoint[];
	/** Metres flown in the wake since the last point laid. */
	readonly carry: number;
	/** Points laid this run: each one's seed. */
	readonly laid: number;
}

/** The rules: the tuning, and the street's height under a point (city/ground `groundTop`). */
export interface BoostWakeRules {
	readonly tuning: BoostWakeTuning;
	readonly street: (x: number, z: number) => number;
}

export const NO_WAKE: BoostWakeState = { pending: [], carry: 0, laid: 0 };

/** `?boostwake=on` (#2403): the Experimental toggle. Stub: test-first (#1557). */
export function pickBoostWake(_search: string): boolean {
	return false;
}

/** One tick of the wake. Stub: test-first (#1557); lays nothing. */
export function stepBoostWake(
	state: BoostWakeState,
	_from: Vec3,
	_to: Vec3,
	_live: boolean,
	_clock: number,
	_rules: BoostWakeRules
): { readonly state: BoostWakeState; readonly due: readonly Vec3[] } {
	return { state, due: [] };
}
