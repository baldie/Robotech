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
import { approach } from '../math';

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
	/** Ms along the ground so far. Absent: not down yet. */
	readonly down?: number;
	/** They go over backward: thrown back off what they hit. */
	readonly back?: true;
}

/** How a roll's speed dies (per second): to `ends` of it over `groundMs`. */
const DIES = -Math.log(TUMBLE.ends) / (TUMBLE.groundMs / 1000);

/** The share of its speed a roll keeps through `dt` s along the ground. */
export const rollKeeps = (dt: number): number => Math.exp(-DIES * dt);

/**
 * `was` a step on, now that they are on the ground or not, going at `speed` (m/s) where
 * the step began at `asked`. Undefined: they are up. Something in its way ends it early.
 */
export function tumbleOn(
	was: Tumble,
	grounded: boolean,
	speed: number,
	asked: number,
	dtMs: number
): Tumble | undefined {
	// Off a step in the middle of it, the roll waits: a fall's time comes on top.
	if (!grounded) return was;
	const down = was.down === undefined ? 0 : was.down + dtMs;
	if (down >= TUMBLE.groundMs || speed < TUMBLE.least) return undefined;
	if (was.down !== undefined && speed < asked * TUMBLE.blocked) return undefined;
	return { down, ...(was.back ? { back: true as const } : {}) };
}

/** Head down this far (radians) by the time they come down. */
const DIVE = 0.7;

/** How far over they are (radians), once round by the time they are up; under 0 going backward. */
export function tumbleTurn({ down, back }: Tumble): number {
	const k = Math.min(1, (down ?? 0) / TUMBLE.groundMs);
	// Quickest as they come down, as the ground they cover is.
	const turn = DIVE + (2 * Math.PI - DIVE) * (1 - (1 - k) ** 1.4);
	return back ? -turn : turn;
}

/** Seconds into the ball, and out of it onto their feet, about a third of the way each (`view`). */
const TUCKS = { in: 0.05, out: 0.07 } as const;
/** How fast (radians a second) a roll cut short is brought round onto its feet. */
const RIGHTS = 18;

/** The ball as it is drawn: `k` 0 .. 1 into it, `turn` radians over. */
export interface TumbleSeen {
	readonly k: number;
	readonly turn: number;
}

/** What is drawn of a roll one frame on, `now` being how it goes (none: over, or never begun). Undefined: nothing. */
export function tumbleSeen(
	was: TumbleSeen | undefined,
	now: Tumble | undefined,
	dtMs: number
): TumbleSeen | undefined {
	if (now) {
		const to = tumbleTurn(now);
		const turn = now.down === undefined ? approach(was?.turn ?? 0, to, dtMs, 0.12) : to;
		return { k: approach(was?.k ?? 0, 1, dtMs, TUCKS.in), turn };
	}
	if (!was) return undefined;
	const k = approach(was.k, 0, dtMs, TUCKS.out);
	if (k < 0.01) return undefined;
	const round = 2 * Math.PI * Math.sign(was.turn);
	const left = round - was.turn;
	const by = Math.min(Math.abs(left), (RIGHTS * dtMs) / 1000);
	return { k, turn: was.turn + Math.sign(left) * by };
}
