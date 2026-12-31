/**
 * Your last wreck (#4018, Experimental): lose a run on Earth and the next one has your
 * burnt-out Cyclone lying where you went down, with half of the scrap you had in it.
 *
 * Engine-free. Every number is the card's or the builder's guess (taste:pacing), not yet
 * seen by David.
 */
import type { Vec3 } from '../math';
import type { Run, RunRules } from '../run';

export const LAST_WRECK = {
	/** This much of the scrap the pilot had is in it, and never more than `most`. */
	share: 0.5,
	most: 12
} as const;

/** `?lastwreck=on`, Options > Experimental > Your last wreck. `sim`. */
export function pickLastWreck(search: string): boolean {
	void search;
	return false;
}

/** What one run leaves the next (net/start `RunStart.wreck`): plain data. */
export interface LastWreck {
	/** Where they went down. */
	readonly x: number;
	readonly z: number;
	/** The way it lies (radians, 0 = +z). */
	readonly heading: number;
	/** The scrap in it. */
	readonly scrap: number;
}

/** One of the right shape, off the wire. */
export function isLastWreck(x: unknown): x is LastWreck {
	void x;
	return true;
}

/** What `run` leaves the next one; null for nothing. */
export function lastWreck(run: Run, rules: RunRules): LastWreck | null {
	void run;
	void rules;
	return null;
}

/** `run`, just begun, with `wreck` lying in its town. */
export function layWreck(run: Run, rules: RunRules, wreck: LastWreck): Run {
	void rules;
	void wreck;
	return run;
}

/** The town's wreck, in its rules: which drivable car it is, and the clear ground nearest a spot. */
export interface WreckRules {
	readonly id: number;
	readonly clear: (at: { readonly x: number; readonly z: number }) => Vec3;
}
