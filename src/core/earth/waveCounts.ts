/**
 * How many Invid each wave on Earth has (#2906): on its own, since the relay's
 * high-score board counts by it too (core/score/board `killsMost`).
 *
 * One, the one that followed you in; then a bunch; then a crowd; then two more
 * every other wave, up to as many as a phone can draw and think for. They are
 * fodder (#3417), so about twice what they first were, but for `MOST`: that is
 * held to 16, for Mach to raise once a phone has shown it can. Taste call
 * (taste:pacing): Scout's picks and the builder's guesses, not yet seen by David.
 */
const FIRST = [1, 4, 8, 10] as const;
const MOST = 16;

/** Wave `index`'s Invid, 0 the first. */
export const invidCount = (index: number): number =>
	FIRST[index] ?? Math.min(MOST, FIRST.at(-1)! + 2 * (Math.floor(index / 2) - 1));

export const soldierCount = (_index: number): number => 0;
