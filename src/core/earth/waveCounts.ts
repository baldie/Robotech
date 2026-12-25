/**
 * How many Invid each wave on Earth has (#2906): on its own, since the relay's
 * high-score board counts by it too (core/score/board `killsMost`).
 *
 * One, the one that followed you in; then two; then a handful; then one more
 * every other wave, up to as many as a phone can draw and think for. Taste call
 * (taste:pacing): Scout's picks and the builder's guesses, not yet seen by David.
 */
const FIRST = [1, 2, 4, 5] as const;
const MOST = 12;

/** Wave `index`'s Invid, 0 the first. */
export const invidCount = (index: number): number =>
	FIRST[index] ?? Math.min(MOST, FIRST.at(-1)! + Math.floor(index / 2) - 1);
