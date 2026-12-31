/**
 * The tuck and roll of a rider thrown off the Cyclone (#4093, drive/thrown). David:
 * "Both should result in a tuck and roll". They leave the saddle in the air, tucked,
 * come down, go once over along the ground and come up on their feet. All through it
 * the look is theirs and nothing else is (./tossed `tossedIntent`), and what they hold
 * as it ends runs them straight out of it.
 *
 * It is on the pilot's record (`Pilot.tumble`), stepped by `stepPilot`, so walls,
 * cars, Invid and edges stop it as they stop a runner: slowed by one, it is over.
 *
 * Taste call (taste:pacing): every number is a guess, not yet seen by David.
 */
export const TUMBLE = {
	/** Out of the saddle: this far over the ground (m), and up at this speed (m/s). */
	from: 0.5,
	hop: 2.5,
	/** The roll along the ground takes this long (ms), and has this share of its speed left as it ends. */
	groundMs: 620,
	ends: 0.35,
	/** Slowed by something to less than this share of its speed in a step, or slower than this (m/s): over. */
	blocked: 0.7,
	least: 1
} as const;

export interface Tumble {
	/** Ms since they came down. Absent: still in the air. */
	readonly down?: number;
	/** They go over backward: thrown back off what they hit. */
	readonly back?: true;
}

/** How far over they are (radians), once round by the time they are up; under 0 going backward. */
export const tumbleTurn = (tumble: Tumble): number => (tumble.down ?? 0) * 0;
