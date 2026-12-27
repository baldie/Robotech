/**
 * The city's triangle line, whole (#519), and the effects' slice of it.
 *
 * Every frame in Macross City stays under 450,000 triangles on a desktop and
 * 300,000 on low power. What fills that line, at its worst:
 *
 * - the city itself, on its heaviest seed (render/city/build.checks measures it);
 * - the broken glass at its cap (core/city/glass `worstTriangles`);
 * - the lobbies round the pilot, with the shutters and lifts (core/city/stream `LOBBIES`);
 * - the transient effects: every pooled puff, decal or piece of debris that
 *   comes and goes in play (`FX_BUDGET`, below).
 *
 * `CITY_LINE` sums them; lobbies.checks.ts and fxBudget.test.ts hold the sum
 * under the line on both tiers.
 *
 * The effects' slice is counted, not guessed: every pool has a share in
 * `FX_SHARES`, the shares together fit `FX_BUDGET`, and each pool claims its
 * share when it is built (`claimFx`), which throws if the pool has grown past
 * it. A new pool adds one line to `FX_SHARES` (its most triangles on each
 * tier, and its issue) and one `claimFx` call where it is built; the test
 * then fails if the slice cannot hold it.
 *
 * The slice is funded by the glass's glitter (#519): its cap on a desktop
 * went from 3,200 flakes to 1,200, the pavement keeping the last few hits'
 * glitter instead of the last dozen. Low power had room under its line, and
 * keeps its glitter. The loot beams (#556) took 64 more flakes of it on a
 * desktop (1,200 to 1,136), so the slice grew by as much and the line's
 * total is unchanged; low power's beams fit in its room.
 *
 * The hold's dressing (#670), pipes and housings on the walls and ceiling,
 * added about 2,700 triangles to the heaviest city on a desktop; the city had
 * grown lighter since the last measure by most of that, and 136 flakes of the
 * glass's glitter on a desktop (1,136 to 1,000, as low power's) paid the rest.
 *
 * The wreck scorch (#788), a big burnt smudge where each foe comes down, took
 * 48 more flakes of it on a desktop (1,000 to 952), so the slice grew by as
 * much and the line's total is unchanged; low power's 24 fit in its room.
 *
 * The hop cracks (#804), inked starbursts where a Battloid lands a thruster
 * hop, took 64 more flakes of it on a desktop (952 to 888), so the slice
 * grew by as much and the line's total is unchanged; low power's 32 fit in
 * its room.
 *
 * The ceiling dust (#806), a few trickles indoors when the building shakes,
 * took 16 more flakes of it on a desktop (888 to 872): the glitter lies out on
 * the pavement, out of sight from inside, where the dust falls. The slice grew
 * by 32 and the line stays under its total; low power's 12 fit in its room.
 *
 * The car exhaust (#1334), the driven car's tailpipe, took 24 more flakes of
 * it on a desktop (872 to 848); the slice grew by 48 and the line stays under
 * its total; low power's 24 fit in its room.
 *
 * The damaged cars' smoke (#1497), from under the bonnet, took 96 more flakes
 * of it on a desktop (848 to 752); the slice grew by as much and the line's total
 * is unchanged; low power's 48 fit in its room.
 *
 * The buildings' damage stages (#1632), smoke and fire from a hurt building's
 * windows, took 192 more flakes of it on a desktop (752 to 560) and 26 on low
 * power (1,000 to 974), past the 18 of room it had; the slice grew by as much
 * on both and the line's total is unchanged.
 *
 * The smoke and fire inside a hurt building (#1709), under its ceilings and
 * on its floors round the pilot, took 128 more flakes of it on a desktop (560
 * to 432) and 48 on low power (974 to 926); the slice grew by as much on both
 * and the line's total is unchanged.
 *
 * The last leg's soot streaks (#1710), black smears up the wall over a
 * building's burning windows, took 28 more flakes of it on a desktop (432 to
 * 404) and 12 on low power (926 to 914); the slice grew by as much on both and
 * the line's total is unchanged.
 *
 * The dust a foe's feet shake from an underground ceiling (#2460), in the
 * ceiling dust's own pool, took 48 more flakes of it on a desktop (404 to 356)
 * and 20 on low power (914 to 894): the glitter lies on the street, out of
 * sight from under it. The slice grew by as much on both and the line's total
 * is unchanged.
 *
 * The air rushing out of a raid's hole (#2583), 40 dust streaks and sheets of
 * paper (16 on low power), took 80 more flakes of it on a desktop (356 to
 * 276): a flake is one triangle and a streak two, and the line had 9 to spare.
 * Low power gave 16 (894 to 878) and the other 16 fit in its room. The slice
 * grew by 80 and 32.
 *
 * The dust trails (#3238) are only ever drawn on Earth, and the evacuation's
 * smoke only ever aboard the SDF-1 (an Earth town has none, core/earth/town):
 * no frame holds both. A share says so with `only`, and the slice holds the
 * larger of the two places, not their sum, so the dust took nothing. Nor did the Invid's
 * discs (#3296), which are Earth's alone too: with them low power's Earth is full.
 */
import { LOBBIES } from './stream';
import { worstTriangles } from './glass';

/** Triangles, on each tier. */
export interface Tiers {
	readonly desktop: number;
	readonly lowPower: number;
}

/** The effects' slice of the line: every pool's share together stays under it. */
export const FX_BUDGET: Tiers = { desktop: 2_828, lowPower: 1_138 };

/** A pool that draws from the slice: its most triangles at once, and where it came from. */
export interface FxShare extends Tiers {
	readonly issue: number;
	/** What it is, as the PR and the budget table name it. */
	readonly what: string;
	/** The one place it is ever drawn in, if it is not both: the two are never in one frame. */
	readonly only?: 'macross' | 'earth';
}

/**
 * Each pool's share. Two triangles a puff, a flake or a decal; a pool's
 * share is the most it can draw at once, every slot full.
 */
export const FX_SHARES = {
	/** Four columns and their fires at most, 72 + 16 puffs each (2 and 32 + 8 on low power). */
	evacuationSmoke: {
		desktop: 704,
		lowPower: 160,
		issue: 402,
		what: 'Evacuation smoke and fires',
		only: 'macross'
	},
	/** Three fires at once, 52 puffs each (one, 26 puffs, on low power). */
	carFires: { desktop: 312, lowPower: 52, issue: 479, what: 'Car fires' },
	/** Six burning trees, 42 puffs each (three, 22 puffs, on low power). */
	treeFires: { desktop: 504, lowPower: 132, issue: 480, what: 'Burning trees' },
	/** One decal a round, a ring of 192 (64 on low power): core/gun/holes HOLE_CAP. */
	bulletHoles: { desktop: 384, lowPower: 128, issue: 483, what: 'Bullet holes' },
	/**
	 * Buildings coming down (#454): window smoke, rumble dust, the collapse's
	 * burst and the rubble's fire, one pool of 540 puffs (105 on low power);
	 * since #531 the smoke under a badly hurt building's ceiling round the
	 * pilot, 24 more (8); and since #581 the burst doubled, 200 more (40):
	 * 764 puffs (153). Low power fits whole (306 of the 528 left after #483's
	 * bullet holes). On a desktop the bullet holes leave 96: this takes them
	 * (48 puffs) and the other 716 puffs come out of the broken glass's cap
	 * (core/city/glass GlassOptions.cede, render/city/ruinView ruinCede), so
	 * a desktop's line is unchanged.
	 */
	buildingRuins: {
		desktop: 96,
		lowPower: 306,
		issue: 454,
		what: 'Falling buildings: smoke, dust and fire'
	},
	/**
	 * A beam on each pickup, the 32 nearest (core/onfoot/loot LOOT_BEAMS),
	 * two triangles each. On a desktop, paid by 64 flakes of the glass's glitter.
	 */
	lootBeams: { desktop: 64, lowPower: 64, issue: 556, what: 'Loot beams' },
	/**
	 * A burnt smudge where each foe came down, a ring of 24 (12 on low power):
	 * core/combat/wreckScorch WRECK_SCORCH_CAP. On a desktop, paid by 48 flakes
	 * of the glass's glitter.
	 */
	wreckScorch: { desktop: 48, lowPower: 24, issue: 788, what: 'Wreck scorch' },
	/**
	 * Two marks a hop landing, a ring of 32 (16 on low power):
	 * core/guardian/hopCracks CRACK_CAP. On a desktop, paid by 64 flakes of
	 * the glass's glitter.
	 */
	hopCracks: { desktop: 64, lowPower: 32, issue: 804, what: 'Hop cracks' },
	/**
	 * Dust sifting from the ceiling round the pilot indoors, or shaken from it
	 * underground by a foe overhead (#2460), 40 puffs (16 on low power):
	 * core/onfoot/ceilingDust CEILING_DUST.pool. Paid by the glass's glitter.
	 */
	ceilingDust: { desktop: 80, lowPower: 32, issue: 806, what: 'Ceiling dust' },
	/**
	 * The driven car's tailpipe, 24 puffs (12 on low power): core/smoke/carExhaust
	 * CAR_EXHAUST.puffs. On a desktop, paid by 24 flakes of the glass's glitter.
	 */
	carExhaust: { desktop: 48, lowPower: 24, issue: 1334, what: 'Car exhaust' },
	/**
	 * Damaged cars' bonnets, 48 puffs (24 on low power): core/smoke/carSmoke
	 * CAR_SMOKE.puffs. On a desktop, paid by 96 flakes of the glass's glitter.
	 */
	carSmoke: { desktop: 96, lowPower: 48, issue: 1497, what: 'Damaged car smoke' },
	/**
	 * A hurt building's four damage stages (#1632): smoke from its top windows,
	 * fire from a few of its windows, and its rubble's long heavy column, 96
	 * puffs (22 on low power): core/smoke/stageSmoke STAGE_SMOKE. Paid by 192
	 * flakes of the glass's glitter on a desktop, 26 on low power.
	 */
	buildingStages: {
		desktop: 192,
		lowPower: 44,
		issue: 1632,
		what: 'Building damage stages: smoke and fire'
	},
	/**
	 * Inside a hurt building (#1709): smoke and dust under the ceiling round
	 * the pilot from its heavy stage, fire on the floor in its last leg, 64
	 * puffs (24 on low power): core/smoke/insideSmoke INSIDE_SMOKE. Paid by
	 * 128 flakes of the glass's glitter on a desktop, 48 on low power.
	 */
	insideSmoke: {
		desktop: 128,
		lowPower: 48,
		issue: 1709,
		what: 'Smoke and fire inside a hurt building'
	},
	/**
	 * Soot up the wall over a building's burning windows at its last leg
	 * (#1710), a ring of 14 (6 on low power): core/city/sootStreaks
	 * SOOT_STREAKS.cap. Paid by 28 flakes of the glass's glitter on a
	 * desktop, 12 on low power.
	 */
	sootStreaks: { desktop: 28, lowPower: 12, issue: 1710, what: 'Last-leg soot streaks' },
	/**
	 * Dust and paper sucked out through a raid's hole (#2583), 40
	 * quads (16 on low power): core/waves/airRush AIR_RUSH.streaks. Its own
	 * share, not an idle pool's: any pool can be busy as a raid begins. Paid by the
	 * glass's glitter.
	 */
	airRush: { desktop: 80, lowPower: 32, issue: 2583, what: 'Air rushing out of a raid hole' },
	/**
	 * The dust behind the Cyclone and the Invid on Earth's sand, one pool of 132
	 * puffs (54 on low power): core/smoke/dustTrails DUST_TRAILS. In the evacuation
	 * smoke's place, which Earth never has.
	 */
	dustTrails: { desktop: 264, lowPower: 108, issue: 3238, what: 'Dust trails', only: 'earth' },
	/**
	 * The balls at armed Invid's barrels and the discs they fire, 96 quads (26 on low
	 * power): core/earth/invidDiscs DISC_POOL. In the evacuation smoke's place too.
	 */
	invidDiscs: { desktop: 192, lowPower: 52, issue: 3296, what: 'Invid discs', only: 'earth' }
} as const satisfies Record<string, FxShare>;

export type FxPool = keyof typeof FX_SHARES;

const tier = (lowPower: boolean) => (lowPower ? 'lowPower' : 'desktop');

/** A pool's share on this tier. */
export function fxShare(pool: FxPool, lowPower: boolean): number {
	return FX_SHARES[pool][tier(lowPower)];
}

/** Every pool's share on this tier, together, in whichever place has more of them. */
export function fxSpent(lowPower: boolean): number {
	const n = { both: 0, macross: 0, earth: 0 };
	for (const s of Object.values(FX_SHARES) as FxShare[]) n[s.only ?? 'both'] += s[tier(lowPower)];
	return n.both + Math.max(n.macross, n.earth);
}

/** What is left of the slice on this tier, for the next pool. */
export function fxSpare(lowPower: boolean): number {
	return FX_BUDGET[tier(lowPower)] - fxSpent(lowPower);
}

/**
 * A pool, built, claims its share: `triangles` is the most it can draw at
 * once. Throws if that is past its share, so a pool grown in a tuning pass
 * fails its first test rather than the frame.
 */
export function claimFx(pool: FxPool, lowPower: boolean, triangles: number): number {
	const share = fxShare(pool, lowPower);
	if (triangles > share)
		throw new Error(
			`${FX_SHARES[pool].what} would draw ${triangles} triangles, past its share of ${share} (core/city/fxBudget, #519)`
		);
	return triangles;
}

/** The lines themselves: a frame in the city stays under these. */
export const LINE: Tiers = { desktop: 450_000, lowPower: 300_000 };

/**
 * The heaviest city of seeds 0-39, levels on (#297): seed 29 on both tiers.
 * render/city/build.checks measures it and fails if a round adds geometry
 * past it: re-measure, and see what still fits.
 */
export const HEAVIEST_CITY: Tiers = { desktop: 436_175, lowPower: 232_561 };

/** Everything the line holds at its worst, by what holds it. */
export function cityLine(lowPower: boolean) {
	const t = tier(lowPower);
	const parts = {
		city: HEAVIEST_CITY[t],
		glass: worstTriangles(lowPower),
		lobbies: LOBBIES.triangles[t],
		effects: FX_BUDGET[t]
	};
	const total = parts.city + parts.glass + parts.lobbies + parts.effects;
	return { parts, total, line: LINE[t], headroom: LINE[t] - total };
}
