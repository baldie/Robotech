/**
 * What a Scout does about the thing it has its mind on (#4059, ./attention): the one new
 * choice of the colony's, made as ./../instincts makes the others. A plain sum of how much it
 * cares (a weight) by what it has perceived (0 to 1), and the most is what it does.
 *
 * By Decision 0021 it only weighs. What it could do is ./../scout's own (stand and look, walk
 * where its ground lets it, carry on), and whether it may is ./attend's. The six numbers of
 * `Curious` are all there is to tune, the one table for every Scout.
 */
import type { NeighborView } from '../neighbors';
import type { OpenGround, Spot } from '../openGround';
import type { Scout } from '../scout';
import type { Act, Attention, Focus } from './attention';

/** What it goes by. */
export const CARES = [
	/** For a look from where it stands: how strong and how new the thing is. */
	'glance',
	/** For going to see: the same, the more while there is still something of it to see. */
	'probe',
	/** Against going to see: how far it is. */
	'stretch',
	/** For drawing off: how strong it is and how close, new to it or not. */
	'alarm',
	/** For carrying on: what it is at, a plant above all. */
	'habit',
	/** For a way others it sees are going, against one they stand in: what ./../instincts makes of them. */
	'company'
] as const;
export type Care = (typeof CARES)[number];
export type Curious = Readonly<Record<Care, number>>;

/** How far each may go. None below 0: which way it pulls is innate. */
export const CURIOUS_RANGES: Readonly<Record<Care, { readonly least: 0; readonly most: number }>> =
	Object.freeze({
		glance: { least: 0, most: 1 },
		probe: { least: 0, most: 1 },
		stretch: { least: 0, most: 1 },
		alarm: { least: 0, most: 2 },
		habit: { least: 0, most: 1 },
		company: { least: 0, most: 2 }
	});

export const CURIOUS_SCHEMA = 'invid-scout-curiosity';
export const CURIOUS_VERSION = 1;
export interface CuriousTable {
	readonly schema: typeof CURIOUS_SCHEMA;
	readonly version: typeof CURIOUS_VERSION;
	readonly id: string;
	readonly weights: Curious;
}

/** Set by hand, to start from: a look first, then over to see if there is still something there. Guesses. */
export const CURIOUS_REFERENCE: CuriousTable = Object.freeze({
	schema: CURIOUS_SCHEMA,
	version: CURIOUS_VERSION,
	id: 'v2-reference',
	weights: Object.freeze({
		...{ glance: 0.9, probe: 1, stretch: 0.3, alarm: 1.5, habit: 0.35, company: 0.3 }
	})
});

/** Starting values, in ticks and metres: to be tuned with ./attention `ATTENTION`. */
export const CURIOUS = {
	/** A look, turning to it with that. */
	glance: 75,
	/** It looks a thing over from this far off, and stands there this long. */
	off: 4,
	stands: 90,
	/** It has got there inside this: others may stand where it meant to. */
	there: 3,
	/** It draws off so far, from what is nearer than this. */
	away: 14,
	close: 25,
	/** It goes no further than this to see, nor by a way so many times as long as straight there. */
	furthest: 60,
	roundabout: 2,
	/** No nearer for this long, by `gain` m, it gives up; and after `longest` whatever happens. */
	noNearer: 90,
	gain: 0.5,
	longest: 900,
	/** It settles what to do about one thing no more than this many times. */
	asks: 3
} as const;

export type CuriousRead =
	| { readonly ok: true; readonly table: CuriousTable }
	| { readonly ok: false; readonly why: string };
/** The table in `raw`, frozen, or why it is refused. It mends nothing. */
export function readCurious(raw: unknown): CuriousRead {
	void raw;
	return { ok: false, why: '' };
}

/** One thing it could do. */
export interface Option {
	readonly does: Act;
	readonly feasible: boolean;
	/** Why not. */
	readonly why?: string;
	readonly cues: Readonly<Partial<Record<Care, number>>>;
	/** Where it would go. */
	readonly to?: Spot;
}

/** Which way `where` is from `from`, radians on the map. */
export function bearingTo(from: Spot, where: Focus['where']): number {
	void [from, where];
	return 0;
}

/** All it could do about `focus`, one of each of `ACTS`, those it cannot or has done with them. */
export function optionsFor(
	s: Scout,
	focus: Focus,
	ground: OpenGround,
	tick: number,
	view: NeighborView
): Option[] {
	void [s, focus, ground, tick, view];
	return [];
}

/** The one of `options` it would rather, by `w`; the first of `ACTS` of two alike. */
export function pickAct(w: Curious, options: readonly Option[]): Option | null {
	void [w, options];
	return null;
}

/** What `o` comes to by `w`. */
export function worthOf(w: Curious, o: Option): number {
	void [w, o];
	return 0;
}

/** `was`, a tick on in what it is doing: as it was, or done with that (`ended`). */
export function goOn(was: Attention, s: Scout, tick: number): Attention {
	void [s, tick];
	return was;
}
