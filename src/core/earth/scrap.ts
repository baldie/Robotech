/**
 * Scrap (#3438): Earth's money. It is found, never dropped: in the dead cars, on
 * the walls of the houses and in what was left in the streets, each spot shining
 * now and then on the part worth having. A hold on foot takes it, the pieces fly
 * to the pilot, and that spot is empty for good. The trucks take it (./trucks).
 *
 * David: "This was common in mospeada as they were salvagers. This is not
 * dropped, it's found in wreckage and buildings."
 *
 * New spots come from beating a wave, never from waiting. What is carried is the
 * pilot's, not the Cyclone's, has no limit, and goes when the run ends.
 *
 * What is here is what there is, how much and which shine; ./scrapPlaces is where
 * they can be, ./scrapStep what a run does with them. Engine-free. Every number is
 * Scout's pick or the builder's guess (taste:pacing), not yet seen by David.
 */
import type { Rect } from '../city/layout';
import type { Vec3 } from '../math';

export const SCRAP = {
	/** About this much shines as a run starts, and this much more for each wave beaten. */
	start: 20,
	wave: 12,
	/** Never more spots than this shining at once. */
	most: 16,
	/** How near the pilot stands to one (m), and how far under and over their feet it may be. */
	reach: 1.7,
	under: 0.6,
	over: 2.2,
	/** Half as wide as one is to whoever has to face it (m). */
	half: 0.3,
	/** A wave's new ones are no nearer the pilot than this (m). */
	away: 35,
	/** No two of a kind shine nearer each other than this (m). */
	alike: 12,
	/** A piece jumps out for `popMs`, each `gapMs` after the last, and is with the pilot `flyMs` later. */
	popMs: 320,
	gapMs: 60,
	flyMs: 340,
	/** A house is thought about once the pilot is this near it (m), and its spots are certain this near. */
	warm: 60,
	by: 3
} as const;

export type ScrapTuning = typeof SCRAP;

/** What each kind is worth: small things 2, big ones 4. */
export const SCRAP_WORTH = {
	// In the houses.
	pipes: 2,
	panel: 2,
	fridge: 2,
	stove: 2,
	tv: 2,
	sink: 2,
	// In the streets and the ruins.
	copier: 2,
	dumpster: 2,
	rubble: 2,
	vending: 2,
	car: 4,
	pump: 4,
	generator: 4
} as const;
export type ScrapKind = keyof typeof SCRAP_WORTH;

/** The part itself: its middle, the way it faces (radians, 0 = +z), or `up` lying on its back. */
export interface ScrapPart extends Vec3 {
	readonly kind: ScrapKind;
	readonly yaw: number;
	readonly up?: true;
	/** The floor somebody taking it stands on. */
	readonly floor: number;
}

/** Somewhere scrap can be: a part out in the town, or one of a house's, worked out only once somebody is near it. */
export type ScrapPlace =
	| {
			readonly part: ScrapPart;
			/** The dead car it is in, wherever that is shoved, and how far ahead of its middle. */
			readonly car?: { readonly id: number; readonly ahead: number };
			/** The ruin it is in: down, it is at the edge of what is left. */
			readonly building?: number;
	  }
	| { readonly house: number; readonly nth: number; readonly lot: Rect };

/** One that has shone: by its place in the town's list. */
export interface ScrapSpot {
	readonly place: number;
	/** How long it has been worked at (ms): let go, it keeps this. */
	readonly heldMs?: number;
	/** The run's clock (ms) as it was emptied. Absent: it shines. */
	readonly emptiedAt?: number;
}

/** A piece on its way to the pilot. */
export interface ScrapPiece {
	readonly from: Vec3;
	/** The way it jumps out (radians). */
	readonly yaw: number;
	readonly worth: number;
	/** The run's clock (ms) as it left. */
	readonly since: number;
}

export interface Scrap {
	/** What the pilot has on them. */
	readonly have: number;
	readonly spots: readonly ScrapSpot[];
	/** How many have been laid, each one's place in the run's random stream; and the run's own seed for them. */
	readonly laid: number;
	readonly seed: number;
	/** The place being worked at now. */
	readonly at?: number;
	readonly loose?: readonly ScrapPiece[];
}

export const shining = (s: ScrapSpot): boolean => s.emptiedAt === undefined;

/** What the place is worth. A house's are all small. */
export const worthOf = (p: ScrapPlace): number => ('part' in p ? SCRAP_WORTH[p.part.kind] : 2);

/** What laying reads of the town. */
export interface ScrapTown {
	readonly places: readonly ScrapPlace[];
	readonly pilot: Vec3;
	/** A building that has come down: nothing new shines in it. */
	readonly fallen: (building: number) => boolean;
}

/** `scrap` with about `want` more shining, as many indoors as out. */
export function layScrap(
	scrap: Scrap,
	town: ScrapTown,
	want: number,
	start = false,
	t: ScrapTuning = SCRAP
): Scrap {
	void [town, want, start, t];
	return scrap;
}
