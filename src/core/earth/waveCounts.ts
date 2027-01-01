/**
 * Who comes in each wave on Earth (#2906, #4358): on its own, since the relay's
 * high-score board counts by it too (core/score/board `killsMost`).
 *
 * David, 2026-12-31: "I want my single players to be able to play against all types
 * of enemies", and "let's do 8 waves, 30 minutes." So the eight bring every kind of
 * Invid, each new one with Scouts alone beside it, but for the green Royal Command
 * Battloid, which joins the pink one in the last. The order and the numbers are
 * Scout's picks (taste:pacing), not yet seen by David.
 */
interface Mix {
	readonly scouts: number;
	readonly soldiers?: number;
	readonly troopers?: number;
	readonly enforcers?: number;
	readonly pink?: number;
	readonly green?: number;
}

/** The run's own waves. Never more than 12 Scouts in one. */
const RUN: readonly Mix[] = [
	{ scouts: 1 },
	{ scouts: 4 },
	{ scouts: 7, soldiers: 1 },
	{ scouts: 8, troopers: 2 },
	{ scouts: 9, soldiers: 1, troopers: 2 },
	{ scouts: 11, enforcers: 1 },
	{ scouts: 12, pink: 1 },
	{ scouts: 12, pink: 1, green: 1 }
];
/**
 * Endless, from the ninth: what the old waves past the tenth had, until #4360 says how
 * it climbs. 16 in all, as many as a phone holds (#3417), and both Royal Command
 * Battloids in every third from the last of the run's own.
 */
const ENDLESS: Mix = { scouts: 10, soldiers: 2, troopers: 3, enforcers: 1 };
const ENDLESS_ROYAL: Mix = { scouts: 9, soldiers: 1, troopers: 3, enforcers: 1, pink: 1, green: 1 };
const ROYAL_EVERY = 3;

/** Earth is won after this many waves (#3411, #4358); past it, the player may finish or go endless. */
export const EARTH_WAVES = RUN.length;
/** What it was before (#4358): `?earthwaves=3`, and the old Fastest runs board. */
export const THREE_WAVES = 3;
/** The furthest wave a run may be asked to open on (`?wave=`, and the Dev section's Start on Wave #, #4045). */
export const OPENING_MOST = 99;
/** The first wave index (0-based) as big as a phone holds: the ninth. */
export const CAP_INDEX = EARTH_WAVES;

const mixOf = (index: number): Mix =>
	RUN[index] ?? ((index - (EARTH_WAVES - 1)) % ROYAL_EVERY ? ENDLESS : ENDLESS_ROYAL);

/** Wave `index`'s Invid of every kind, 0 the first. */
export const invidCount = (index: number): number => {
	const { scouts, soldiers = 0, troopers = 0, enforcers = 0, pink = 0, green = 0 } = mixOf(index);
	return scouts + soldiers + troopers + enforcers + pink + green;
};

/**
 * Wave `index`'s endless edge (#3411): 0 through the run's own waves and the first of
 * endless, then +1 every wave with no ceiling. Scouts notice, chase and strike better
 * first, then get tougher later, as in the city.
 */
export const invidEdge = (index: number): number => Math.max(0, Math.floor(index) - CAP_INDEX);

/**
 * How many of wave `index`'s Invid are Soldiers (#3424), each in a Scout's place. In a
 * run of three waves (`last`, `?earthwaves=3`) those three are Scouts alone, as they were.
 */
export const soldierCount = (index: number, last: number = EARTH_WAVES): number =>
	index < last && last === THREE_WAVES ? 0 : (mixOf(index).soldiers ?? 0);

/** How many are Shock Troopers (#3425), each in a Scout's place too. */
export const trooperCount = (index: number): number => mixOf(index).troopers ?? 0;

/** How many are Enforcers (#3426): never two. */
export const enforcerCount = (index: number): number => mixOf(index).enforcers ?? 0;

/** How many are the pink Royal Command Battloid (#3432), in a Scout's place: never two. */
export const pinkCount = (index: number): number => mixOf(index).pink ?? 0;

/** ...and the green one. */
export const greenCount = (index: number): number => mixOf(index).green ?? 0;
