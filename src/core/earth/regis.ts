/** The Regis (#3916): stubs, for the tests that come first. */
import type { Vec3 } from '../math';
import { ENFORCER } from './enforcer';
import type { Rumble } from './houseHarm';
import type { Scout, ScoutStep } from './scout';
import { SOLDIER } from './soldier';
import type { InvidKind } from './tremors';
import { TROOPER } from './trooper';

/** What she speaks to, the least pressing first: a later one takes an earlier one's place while neither is said yet. */
export const MOMENTS = ['wave', 'spotted', 'lost', 'down'] as const;
export type RegisMoment = (typeof MOMENTS)[number];

export const REGIS = {
	/** She is heard this far off (m): she takes nobody further than it from every player. */
	reach: 60,
	/** Quiet after a line, the least and the most (ms); as a run starts; and once the one she was in is destroyed. */
	quietMs: [25_000, 45_000],
	firstMs: 15_000,
	goneMs: 60_000,
	/** With a Soldier about, how often she takes a Shock Trooper or an Enforcer all the same. */
	rare: 0.15,
	/** She lets a moment go once it is this old (ms). A wave takes half a minute to come down, and then has to walk in. */
	freshMs: { wave: 75_000, spotted: 4000, lost: 5000, down: 4000 },
	/** How fast it turns to whoever she speaks of (radians a second). */
	turn: {
		scout: 2.4,
		soldier: SOLDIER.turn,
		shockTrooper: TROOPER.turnFire,
		enforcer: ENFORCER.turn
	}
} as const;

/** How long each line for a moment lasts (ms): stand-ins, as many as there are recordings to come (#3917). */
export const LINES: Readonly<Record<RegisMoment, readonly number[]>> = {
	wave: [3600, 3000, 4200, 3400],
	spotted: [2600, 3200, 2800, 3600],
	lost: [3000, 3800, 3200, 2800, 4200],
	down: [2800, 3400, 3000, 3800, 2400]
};

/** Something for her to speak to, and who or where it was. */
export interface Happened {
	readonly moment: RegisMoment;
	/** Where it was, as one of hers had it; null: nowhere. */
	readonly at: Vec3 | null;
	/** The one of hers it happened to, if she speaks to that. */
	readonly whom?: number;
}
/** ...waiting for one she can speak through. */
export interface Waiting extends Happened {
	readonly ms: number;
	/** Her pick's two draws (0 to 1): which sort of Invid, and which of those. */
	readonly sort: number;
	readonly which: number;
}
/** The line she is speaking. */
export interface RegisLine extends Happened {
	/** The Invid she is in. */
	readonly who: number;
	/** Which of the moment's lines (`LINES`). */
	readonly line: number;
	/** Ms since she took it, and how long the line is. */
	readonly ms: number;
	readonly lastsMs: number;
}
/** All there is to her. */
export interface Regis {
	readonly speaks: RegisLine | null;
	readonly waits: Waiting | null;
	/** Ms till she will speak again. */
	readonly quietMs: number;
	/** How many times she has drawn, for the next. */
	readonly drawn: number;
	/** The last line for each moment: never the same twice running. */
	readonly last: Partial<Record<RegisMoment, number>>;
	/** The last wave she knows of. */
	readonly wave: number;
}

/** Why a line was cut short: the Invid she was in destroyed, thrown off its feet, running from a falling house, or no longer there. */
export type RegisCut = 'down' | 'thrown' | 'fled' | 'gone';
/** A line starting, ending when it should, or cut short. */
export type RegisSaid = {
	readonly who: number;
	readonly what: InvidKind;
	/** Where that Invid is. */
	readonly at: Vec3;
	readonly moment: RegisMoment;
	readonly line: number;
} & (
	| { readonly kind: 'starts'; readonly lastsMs: number }
	| { readonly kind: 'over' }
	| { readonly kind: 'cut'; readonly why: RegisCut }
);

export const pickRegis = (search: string): boolean => search === 'not yet';

export const QUIET: Regis = {
	speaks: null,
	waits: null,
	quietMs: 0,
	drawn: 0,
	last: {},
	wave: -1
};

export const busy = (s: Scout): boolean => s.id < 0;

export const chosen = (
	_: Pick<Waiting, 'sort' | 'which'>,
	invid: readonly Scout[],
	ears: readonly Vec3[]
): Scout | null => (ears.length < 0 ? invid[0]! : null);

export const holds = (s: Scout): ScoutStep | null => (s.id < 0 ? { scout: s } : null);

/** What of a step she hears: hers before it and after, and any that went down in it. */
export interface RegisHears {
	readonly was: readonly Scout[];
	readonly now: readonly Scout[];
	readonly down: readonly Vec3[];
	readonly ears: readonly Vec3[];
	readonly rumbles?: readonly Rumble[] | undefined;
	readonly wave: { readonly index: number; readonly fighting: boolean; readonly seed: number };
}

export const spoken = (
	regis: Regis | undefined,
	hears: RegisHears
): { readonly regis: Regis; readonly said?: RegisSaid } => ({
	regis: regis ?? { ...QUIET, wave: hears.wave.index }
});

export const REGIS_CODE = { holds, spoken } as const;
