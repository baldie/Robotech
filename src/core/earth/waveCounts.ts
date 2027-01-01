/**
 * Who comes in each wave on Earth (#2906, #4358, #4360): on its own, since the relay's
 * high-score board counts by it too (core/score/board `killsMost`).
 *
 * David, 2026-12-31: "I want my single players to be able to play against all types
 * of enemies", and "let's do 8 waves, 30 minutes." So the eight bring every kind of
 * Invid, each new one with Scouts alone beside it, but for the green Royal Command
 * Battloid, which joins the pink one in the last.
 *
 * Endless, from the ninth (#4360): Scouts reach a maximum, every wave trades some of
 * them for stronger Invid until wave 16 is all Royal Command Battloids (pink, green and
 * 8 black), with at most 16 Invid and 4 Battloids out at once (up to 6 in co-op), back
 * to back from the sky. From wave 17, Battloids climb in toughness and attack cadence
 * while warnings stay unchanged; Scouts stay fodder.
 *
 * The shape is David's; the numbers are Scout's picks (taste:pacing), not yet seen by David.
 */
export interface Mix {
	readonly scouts: number;
	readonly soldiers?: number;
	readonly troopers?: number;
	readonly enforcers?: number;
	readonly pink?: number;
	readonly green?: number;
	readonly black?: number;
}

export type FullMix = Required<Mix>;

/** Endless schedule: the #4360 climb (default), or `old` (`?earthendless=old`, `sim`) for the earlier flat mix and Scout edge. */
export type EarthEndless = 'climb' | 'old';

/** The run's own waves (1..8). Never more than 12 Scouts in one. */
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
 * Endless climb (#4360), waves 9..16 (indices 8..15); wave 16+ repeats the last entry
 * while Royal Command Battloids climb in toughness and attack cadence from wave 17.
 */
const CLIMB: readonly Mix[] = [
	{ scouts: 12, soldiers: 1, troopers: 1, enforcers: 1, black: 1 },
	{ scouts: 10, soldiers: 2, troopers: 2, enforcers: 1, black: 1 },
	{ scouts: 8, soldiers: 2, troopers: 3, enforcers: 1, pink: 1, green: 1 },
	{ scouts: 6, soldiers: 2, troopers: 3, enforcers: 2, black: 2 },
	{ scouts: 4, soldiers: 2, troopers: 3, enforcers: 2, black: 3 },
	{ scouts: 2, soldiers: 1, troopers: 3, enforcers: 2, pink: 1, green: 1, black: 2 },
	{ scouts: 0, troopers: 2, enforcers: 2, black: 6 },
	{ scouts: 0, pink: 1, green: 1, black: 8 }
];

/** Earlier endless mix kept behind `?earthendless=old` (`sim`, #4360). */
const OLD_ENDLESS: Mix = { scouts: 10, soldiers: 2, troopers: 3, enforcers: 1 };
const OLD_ENDLESS_ROYAL: Mix = {
	scouts: 9,
	soldiers: 1,
	troopers: 3,
	enforcers: 1,
	pink: 1,
	green: 1
};
const ROYAL_EVERY = 3;

/** Earth is won after this many waves (#3411, #4358); past it, the player may finish or go endless. */
export const EARTH_WAVES = RUN.length;
/** What it was before (#4358): `?earthwaves=3`, and the old Fastest runs board. */
export const THREE_WAVES = 3;
/** The furthest wave a run may be asked to open on (`?wave=`, and the Dev section's Start on Wave #, #4045). */
export const OPENING_MOST = 99;
/** The first wave index (0-based) as big as a phone holds: the ninth. */
export const CAP_INDEX = EARTH_WAVES;
/** The last wave index (0-based) with base Battloids: wave 16 (index 15); wave 17 starts the climb (#4360). */
export const ROYAL_EDGE_FROM = EARTH_WAVES + CLIMB.length - 1;
/** Concurrent caps (#4360): never more than 16 Invid, and 4 Battloids solo (+1 per extra co-op player up to 6). */
export const CAP_OUT = 16;
export const CAP_ROYALS = 4;
export const COOP_ROYALS_MOST = 6;

/** How many Royal Command Battloids may be out at once for `players` players (#4360). */
export const royalsOutCap = (players = 1): number =>
	Math.min(COOP_ROYALS_MOST, CAP_ROYALS + Math.max(0, Math.floor(players) - 1));

const fullOf = (m: Mix): FullMix => ({
	scouts: m.scouts,
	soldiers: m.soldiers ?? 0,
	troopers: m.troopers ?? 0,
	enforcers: m.enforcers ?? 0,
	pink: m.pink ?? 0,
	green: m.green ?? 0,
	black: m.black ?? 0
});

const mixOf = (index: number, mode: EarthEndless = 'climb'): Mix => {
	const i = Math.max(0, Math.floor(index));
	const base = RUN[i];
	if (base) return base;
	if (mode === 'old')
		return (i - (EARTH_WAVES - 1)) % ROYAL_EVERY ? OLD_ENDLESS : OLD_ENDLESS_ROYAL;
	return CLIMB[Math.min(i - EARTH_WAVES, CLIMB.length - 1)]!;
};

const mixTotal = (m: FullMix): number =>
	m.scouts + m.soldiers + m.troopers + m.enforcers + m.pink + m.green + m.black;

/**
 * Full wave mix for wave `index` (0-based), `last` waves to win, `mode` endless schedule,
 * and `players` co-op players (#4360). Each extra player adds half a wave again, never adding
 * a second Corg (`green`) or Sera (`pink`).
 */
export function waveMix(
	index: number,
	last: number = EARTH_WAVES,
	mode: EarthEndless = 'climb',
	players = 1
): FullMix {
	const raw = fullOf(mixOf(index, mode));
	const base: FullMix =
		index < last && last === THREE_WAVES
			? {
					scouts: mixTotal(raw),
					soldiers: 0,
					troopers: 0,
					enforcers: 0,
					pink: 0,
					green: 0,
					black: 0
				}
			: raw;
	const p = Math.max(1, Math.floor(players));
	if (p <= 1) return base;
	const total = mixTotal(base);
	const extra = Math.round(total * (1 + 0.5 * (p - 1))) - total;
	if (extra <= 0) return base;
	// Distribute extra slots proportionally across repeatable kinds (never a second pink or green).
	// When black Battloids are part of the wave (or the wave is all Battloids), pink+green's share adds black Battloids.
	const royalWeight =
		base.black > 0 || base.scouts + base.soldiers + base.troopers + base.enforcers === 0
			? base.black + base.pink + base.green
			: 0;
	const keys = ['black', 'enforcers', 'troopers', 'soldiers', 'scouts'] as const;
	const weights: Record<(typeof keys)[number], number> = {
		black: royalWeight,
		enforcers: base.enforcers,
		troopers: base.troopers,
		soldiers: base.soldiers,
		scouts: base.scouts
	};
	const weightSum = keys.reduce((s, k) => s + weights[k], 0);
	const added: Record<(typeof keys)[number], number> = {
		black: 0,
		enforcers: 0,
		troopers: 0,
		soldiers: 0,
		scouts: 0
	};
	if (weightSum <= 0) {
		added.scouts = extra;
	} else {
		let used = 0;
		const rem = keys.map((k) => {
			const exact = (extra * weights[k]) / weightSum;
			const whole = Math.floor(exact);
			added[k] = whole;
			used += whole;
			return { k, frac: exact - whole };
		});
		rem.sort((a, b) => b.frac - a.frac);
		for (let i = 0; i < extra - used; i++) added[rem[i]!.k]++;
	}
	return {
		scouts: base.scouts + added.scouts,
		soldiers: base.soldiers + added.soldiers,
		troopers: base.troopers + added.troopers,
		enforcers: base.enforcers + added.enforcers,
		pink: base.pink,
		green: base.green,
		black: base.black + added.black
	};
}

/** Wave `index`'s Invid of every kind, 0 the first. */
export const invidCount = (index: number, mode: EarthEndless = 'climb'): number =>
	mixTotal(fullOf(mixOf(index, mode)));

/**
 * Wave `index`'s endless edge (#3411, #4360):
 * - In `climb` (default): 0 through wave 16 (index 15), then +1 every wave from wave 17 with no
 *   ceiling — applied only to Royal Command Battloids (tougher hulls and shorter waits between
 *   attacks; warnings unchanged; Scouts and ground Invid stay at base).
 * - In `old` (`?earthendless=old`): 0 through wave 9, then +1 every wave as before #4360.
 */
export const invidEdge = (index: number, mode: EarthEndless = 'climb'): number =>
	Math.max(0, Math.floor(index) - (mode === 'old' ? CAP_INDEX : ROYAL_EDGE_FROM));

/**
 * How many of wave `index`'s Invid are Soldiers (#3424), each in a Scout's place. In a
 * run of three waves (`last`, `?earthwaves=3`) those three are Scouts alone, as they were.
 */
export const soldierCount = (
	index: number,
	last: number = EARTH_WAVES,
	mode: EarthEndless = 'climb'
): number => (index < last && last === THREE_WAVES ? 0 : (mixOf(index, mode).soldiers ?? 0));

/** How many are Shock Troopers (#3425), each in a Scout's place too. */
export const trooperCount = (index: number, mode: EarthEndless = 'climb'): number =>
	mixOf(index, mode).troopers ?? 0;

/** How many are Enforcers (#3426): up to two in the endless climb (#4360). */
export const enforcerCount = (index: number, mode: EarthEndless = 'climb'): number =>
	mixOf(index, mode).enforcers ?? 0;

/** How many are the pink Royal Command Battloid (#3432): never two. */
export const pinkCount = (index: number, mode: EarthEndless = 'climb'): number =>
	mixOf(index, mode).pink ?? 0;

/** ...and the green one: never two. */
export const greenCount = (index: number, mode: EarthEndless = 'climb'): number =>
	mixOf(index, mode).green ?? 0;

/** ...and the black ones (#4359, #4360). */
export const blackCount = (index: number, mode: EarthEndless = 'climb'): number =>
	mixOf(index, mode).black ?? 0;
