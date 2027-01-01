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
/** Earth is won after this many waves (#3411); past it, the player may finish or go endless. */
export const EARTH_WAVES = 3;
/** What it was before (#4358): `?earthwaves=3`, and the old Fastest runs board. */
export const THREE_WAVES = 3;
/** The furthest wave a run may be asked to open on (`?wave=`, and the Dev section's Start on Wave #, #4045). */
export const OPENING_MOST = 99;
/** The first wave index (0-based) that reaches the phone cap `MOST` (wave 9: 16 Invid). */
export const CAP_INDEX = 8;
/** The first wave with Shock Troopers: the seventh. */
const TROOPERS_FROM = 6;
/** The first with an Enforcer (#3426): the tenth. */
const ENFORCER_FROM = 9;
/** The first with a Royal Command Battloid (#3432), the pink one, with Scouts alone: the thirteenth. From the nineteenth, every third. */
const PINK_FROM = 12;
/** ...the green one, with Scouts alone too: the sixteenth. */
const GREEN_FROM = 15;
const ROYALS_FROM = 18;

/** Wave `index`'s Invid, 0 the first. */
export const invidCount = (index: number): number =>
	FIRST[index] ?? Math.min(MOST, FIRST.at(-1)! + 2 * (Math.floor(index / 2) - 1));

/**
 * Wave `index`'s endless edge (#3411): 0 while waves still grow in count up to
 * the phone cap (`MOST`, reached at `CAP_INDEX`), then +1 every wave past the
 * cap with no ceiling. Scouts notice, chase and strike better first, then get
 * tougher later, as in the city.
 */
export const invidEdge = (index: number): number => Math.max(0, Math.floor(index) - CAP_INDEX);

/**
 * How many of wave `index`'s Invid are Soldiers (#3424), each in a Scout's place: none
 * before the fourth wave, then one to a crowd, and never more than two. None in the wave
 * that first has Shock Troopers (#3425), nor in the Enforcer's (#3426), so those are met
 * with Scouts alone. A guess.
 */
export const soldierCount = (index: number): number =>
	index < FIRST.length - 1 ||
	index === TROOPERS_FROM ||
	index === ENFORCER_FROM ||
	index === PINK_FROM ||
	index === GREEN_FROM
		? 0
		: invidCount(index) < 14 || pinkCount(index)
			? 1
			: 2;

/**
 * How many are Shock Troopers (#3425), each in a Scout's place too: none before the seventh
 * wave, two there with nobody else new among them, none in the Enforcer's first (#3426),
 * and never more than three. A guess.
 */
export const trooperCount = (index: number): number =>
	index < TROOPERS_FROM || index === ENFORCER_FROM || index === PINK_FROM || index === GREEN_FROM
		? 0
		: index < ENFORCER_FROM
			? 2
			: 3;

/**
 * How many are Enforcers (#3426): one from the tenth wave on, and never two. None in either
 * Royal Command Battloid's first (#3432), which have Scouts alone. A guess.
 */
export const enforcerCount = (index: number): number =>
	index < ENFORCER_FROM || index === PINK_FROM || index === GREEN_FROM ? 0 : 1;

/**
 * How many are the pink Royal Command Battloid (#3432), in a Scout's place: one in the
 * thirteenth wave, whose others are all Scouts, and one in every third from the
 * nineteenth, with one Soldier there at most. Never two. Scout's picks.
 */
export const pinkCount = (index: number): number =>
	index === PINK_FROM || (index >= ROYALS_FROM && (index - ROYALS_FROM) % 3 === 0) ? 1 : 0;

/** ...and the green one: one in the sixteenth wave, whose others are all Scouts, then one beside the pink one from the nineteenth. */
export const greenCount = (index: number): number =>
	index === GREEN_FROM || (index >= ROYALS_FROM && (index - ROYALS_FROM) % 3 === 0) ? 1 : 0;
