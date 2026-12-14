/**
 * Military supplies around Macross City (#443, the roguelike loop, PR #429's
 * design note): what the quiet stretch between waves is for. Each refills one
 * of the run's bars (./meters):
 *
 * - **Missiles**: a UN Spacy ammo crate at the roadside (David; "not in office
 *   buildings" is Scout's call), a salvo or two.
 * - **Dumbfire** (#445): a long single-round crate, rare (one or two a run,
 *   Scout's call), one dumbfire. The bay holds one kind or the other, never
 *   both (David): a crate of the kind the bay does not hold is always taken,
 *   and swaps the load without a word (meters `loadBay`).
 * - **Shield**: a shield pack (David), the bubble's charge back.
 *
 * A supply refills its bar but never past the bar's max (`fillBar`, Scout's
 * call); protoculture is what raises the max (#444). One whose bar is full is
 * left lying (a guess, pacing): a top-up keeps for when you need it, and
 * running low is what sends you looking. They move every run, the city does
 * not (David): a new seed each run, the same layout.
 *
 * Picked up on foot, or by the machine on its legs (Guardian or Battloid,
 * the transform finished: guardian/mode legsDown, #1400): never from the
 * fighter, nor partway through the transform, so a resupply is a landing. Fuel crates went with
 * the fuel meter (#1135, David): their nine went to missile crates (five)
 * and shields (four), the dumbfire kept rare.
 *
 * With the run meters only (standard since #619; none with `?meters=off`): they
 * fill the meters, and there is nothing for them to fill without. Where they lie is city/supplies
 * (in the city's chunk); what they do is here. Engine-free; every number in
 * SUPPLIES is a taste guess (pacing).
 */
import type { Vec3 } from '../math';
import { offFootprint } from '../world/pickups';
import type { Bar, Bay, Meters } from './meters';

export type SupplyKind = 'missiles' | 'dumbfire' | 'shield';

export const SUPPLY_KINDS: readonly SupplyKind[] = ['missiles', 'dumbfire', 'shield'];

export const SUPPLIES = {
	/** How many of each lie about the city in a run. */
	count: { missiles: 12, dumbfire: 2, shield: 10 } as Record<SupplyKind, number>,
	/**
	 * What one puts back: salvos, one
	 * dumbfire (the whole bay, #582: meters loadBay), and full hits' worth of
	 * shield (its whole capacity).
	 */
	fill: { missiles: 2, dumbfire: 1, shield: 5 } as Record<SupplyKind, number>,
	/** No two closer than this on plan, of any kind (m): spread, never heaped. */
	spacing: 110,
	/** Each spot the best of this many tries, farthest from the rest (#439 rule 5: spread evenly, no wide hole). */
	even: 24,
	/** One lies within this of each place a fight is likely (m, #439 rule 5): the breach, the cassette's shops. */
	nearFight: 150,
	/** A missile crate lies at the roadside within this of each UN Spacy cache (m, #439 rule 5, #446). */
	atCache: 40,
	/** How far out from the kerb into the road they sit (m): the parking lane. */
	kerb: 2.5,
	/** And how far from a crossing street's edge (m): never in the junction. */
	junction: 8,
	/** Candidate spots this far apart along each kerb (m). */
	step: 12,
	/** The room one needs, clear of cars, posts and walls, from its middle (m). */
	room: 2.2,
	/** Within this on plan the pilot on foot picks one up (m)... */
	footReach: 2,
	/**
	 * ...or within this of its side (m, #987): the pilot walks round one, so
	 * one stood against, the long dumbfire's nose or a crate's corner, is in reach.
	 */
	footTouch: 0.5,
	/** ...and the machine on its legs, a Guardian's stride wider (m). */
	machineReach: 7,
	/** The highest over one the machine can be and still take it (m): its hips, not a fighter overhead. */
	machineOver: 14
};

export type SupplyTuning = typeof SUPPLIES;

export interface Supply {
	/** Its place in the run's list: stable while the run lasts. */
	readonly id: number;
	readonly kind: SupplyKind;
	/** Where it stands: y is the ground under it. */
	readonly x: number;
	readonly y: number;
	readonly z: number;
	/** Radians about +y: along the kerb. */
	readonly yaw: number;
}

/** The body at `at` can take `supply`: the pilot on foot (`afoot`), else the machine on its legs. */
export function reaches(
	supply: Supply,
	at: Vec3,
	afoot: boolean,
	t: SupplyTuning = SUPPLIES
): boolean {
	const over = at.y - supply.y;
	if (over < -2 || over > (afoot ? 3 : t.machineOver)) return false;
	if (afoot && offFootprint(supply, at.x, at.z) <= t.footTouch) return true;
	return Math.hypot(at.x - supply.x, at.z - supply.z) <= (afoot ? t.footReach : t.machineReach);
}

const short = (bar: Bar) => bar.level < bar.max - 1e-6;

/**
 * The bar `kind` fills is short of full, so it would take one: `shield` is the
 * shield's charge, 0-1. A missile crate of the kind the bay does not hold is
 * always wanted (#445): taking it is the swap.
 */
export function supplyWanted(kind: SupplyKind, meters: Meters, shield: number): boolean {
	if (kind === 'missiles' || kind === 'dumbfire')
		return bayOf(kind) !== meters.bay || short(meters.missiles);
	return shield < 1 - 1e-6;
}

/** What a missile crate loads into the bay (#445). */
export const bayOf = (kind: 'missiles' | 'dumbfire'): Bay =>
	kind === 'dumbfire' ? 'dumbfire' : 'salvo';
