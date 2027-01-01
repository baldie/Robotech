/**
 * The Protoculture brought home to the Alpha Fighter's hangar, and what it buys (#4368,
 * "Alpha and hives"): a pile of canisters on a bench inside the doorway, one for everybody,
 * and two levels each of better guns, missiles and shields for the jet.
 *
 * David, 2026-12-31: "I don't think we should steer too far from the usual, upgrading guns,
 * upgrading missiles, and upgrading shields." Some of it costs more than could be scrounged
 * on the ground, and what is brought home sits there till it is spent.
 *
 * What is here is what there is and what it costs; what a run does with it is
 * ./alphaPileStep's. Engine-free. The prices are Scout's pick, the rest the builder's guess
 * (taste:pacing), not yet seen by David.
 */
import { ALPHA_FLIGHT } from './alphaFlight';
import type { AlphaHangar } from './alphaHangar';
import { CELLS } from './cellTuning';

/** What of the jet can be made better. */
export const ALPHA_PARTS = ['guns', 'missiles', 'shields'] as const;
export type AlphaPart = (typeof ALPHA_PARTS)[number];

/** How far each has been taken: 0 as it was found, to 2. */
export type AlphaLevels = Readonly<Record<AlphaPart, number>>;
export const NO_ALPHA_LEVELS: AlphaLevels = { guns: 0, missiles: 0, shields: 0 };

/** What a level costs: canisters off the pile, and scrap off whoever pays. */
export interface AlphaPrice {
	readonly cans: number;
	readonly scrap: number;
}

export const ALPHA_PILE = {
	/** How near the bench the pilot takes one from it (m). */
	reach: 1.4,
	/** With less than this in its tank, in ticks (a third of it), a canister the jet comes near goes there and not home. */
	low: 6,
	/** The first level of any of the three, and the big one. */
	prices: [
		{ cans: 5, scrap: 0 },
		{ cans: 10, scrap: 50 }
	],
	/** By level: what a round does to an Invid (a Scout takes six, then four, then two), ... */
	guns: [ALPHA_FLIGHT.gun.damage, 1.5, 3],
	/** ...how many missiles leave at a press, ... */
	missiles: [12, 18, 24],
	/** ...and what it takes before it is lost, in pilots. */
	shields: [ALPHA_FLIGHT.hull, 4.5, 7],
	/** Which part the pilot stands at, by how far ahead of the jet's middle they are (m): its guns from here on, its shields from here, its missiles by the wings. */
	gunsFrom: 3.2,
	shieldsFrom: 0.6
} as const;

/** How many whole canisters are on the pile. */
export const pileCans = (h: Pick<AlphaHangar, 'pile'> | undefined): number =>
	Math.floor((h?.pile ?? 0) / CELLS.cell + 1e-6);

/** What `part` of the jet does at the level it is at, by `ALPHA_PILE`. */
export const alphaPower = (h: Pick<AlphaHangar, 'levels'> | undefined, part: AlphaPart): number =>
	ALPHA_PILE[part][h?.levels?.[part] ?? 0] ?? ALPHA_PILE[part].at(-1)!;

/** What the next level of `part` costs; null with none left. */
export const partPrice = (
	h: Pick<AlphaHangar, 'levels'> | undefined,
	part: AlphaPart
): AlphaPrice | null => ALPHA_PILE.prices[h?.levels?.[part] ?? 0] ?? null;

/** What is to be had at the part of the jet the pilot stands at. */
export interface PartOffer extends AlphaPrice {
	readonly part: AlphaPart;
	/** There is not enough for it. */
	readonly short: boolean;
}
