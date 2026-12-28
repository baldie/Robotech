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
/** The first wave with Shock Troopers: the seventh. */
const TROOPERS_FROM = 6;
/** The first with an Enforcer (#3426): the tenth. */
const ENFORCER_FROM = 9;

/** Wave `index`'s Invid, 0 the first. */
export const invidCount = (index: number): number =>
	FIRST[index] ?? Math.min(MOST, FIRST.at(-1)! + 2 * (Math.floor(index / 2) - 1));

/**
 * How many of wave `index`'s Invid are Soldiers (#3424), each in a Scout's place: none
 * before the fourth wave, then one to a crowd, and never more than two. None in the wave
 * that first has Shock Troopers (#3425), nor in the Enforcer's (#3426), so those are met
 * with Scouts alone. A guess.
 */
export const soldierCount = (index: number): number =>
	index < FIRST.length - 1 || index === TROOPERS_FROM || index === ENFORCER_FROM
		? 0
		: invidCount(index) < 14
			? 1
			: 2;

/**
 * How many are Shock Troopers (#3425), each in a Scout's place too: none before the seventh
 * wave, two there with nobody else new among them, none in the Enforcer's first (#3426),
 * and never more than three. A guess.
 */
export const trooperCount = (index: number): number =>
	index < TROOPERS_FROM || index === ENFORCER_FROM ? 0 : index < ENFORCER_FROM ? 2 : 3;

/** How many are Enforcers (#3426): one from the tenth wave on, and never two. A guess. */
export const enforcerCount = (index: number): number => (index < ENFORCER_FROM ? 0 : 1);
