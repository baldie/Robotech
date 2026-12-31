/**
 * What an Invid Scout would rather do, of the few things it could (#3505). ./swarm
 * asks it (#3507), by default on Earth as Directed (#3734) and from the swarm tools.
 *
 * A choice's score is a plain sum, one line for each of TERMS:
 *
 *     how much it cares (a weight)  x  what it has perceived (a cue, 0 to 1)
 *
 * and the highest score is what it does. To see why it chose, `explain` gives the lines.
 *
 * By Decision 0021 it only weighs. The two halves are kept apart:
 *
 * - **Innate, never trained.** What a Scout can sense, do and be ordered to: the caller
 *   (./swarm) finds the choices, says which are `feasible`, and fills in only cues the
 *   Scout has perceived itself. Its claw, its timing, its harm and its orders are not
 *   asked about here at all. Innate here: which way each term pulls (TERMS), how far a
 *   weight may go (RANGES), and which of two equal choices it takes (DOES, then `goal`).
 * - **Trainable.** The six numbers of `Instincts`, and nothing else.
 *
 * Every Scout is given the one table; there is no place here for one of its own, and
 * nothing is kept between calls. No clock, nothing random, engine-free, and it changes
 * nothing it is given.
 */

/**
 * What it can do, all of it ./scout's already: go for the quarry it sees, go to the
 * protoculture it feels, look where it lost one (`ScoutPlaces.hiding`), tend a plant
 * (`ScoutPlaces.rounds`), walk its rounds. In the order a Scout as shipped cares for
 * them, which is how two that score the same are settled.
 */
export const DOES = ['chase', 'feel', 'search', 'tend', 'walk'] as const;
export type Does = (typeof DOES)[number];

/** What it goes by. The first four are cues of a choice's own; the last two are read off the others it sees. */
export const TERMS = [
	/** For it: a quarry in its sight now, by how near. */
	'contact',
	/** For it: protoculture it feels now, by how near (./feel `closeness`). */
	'protoculture',
	/** For it: it saw or felt its quarry about there, by how lately. */
	'evidence',
	/** For it: a place on its rounds, by how long it has been left, a plant of its own counting for more. */
	'tending',
	/** Against it: others it sees standing that way. */
	'crowd',
	/** For it where others it sees are moving that way, against it where they come back from there. */
	'alignment'
] as const;
export type Term = (typeof TERMS)[number];

/** How much each term matters to a Scout: the whole of what may be trained. */
export type Instincts = Readonly<Record<Term, number>>;

/** What it has perceived about one choice, each 0 (nothing) to 1. One left out is nothing. */
export type Cues = Readonly<Partial<Record<Exclude<Term, 'crowd' | 'alignment'>, number>>>;

/** A direction on plan by the way the Scout faces, of length 1; both 0 for none. */
export interface Way {
	readonly ahead: number;
	readonly right: number;
}

/** One thing it could do now. */
export interface Choice {
	readonly does: Does;
	/** Which one of its kind, by a number that stays the same: its place among `ScoutPlaces`, say. No two choices share both. */
	readonly goal: number;
	/** Whether it can and may, as its body, its orders and the place have it. One it cannot is never taken, whatever it scores. */
	readonly feasible: boolean;
	readonly cues: Cues;
	/** Which way it would go. None where it stands already: nobody is in its way then. */
	readonly toward: Way;
}

/**
 * The others it sees near it: what ./neighbors `neighborView` (#3500) gives, or as much of
 * that as is weighed here. Left out, or with nobody in it, both terms are exactly nothing.
 */
export interface Others {
	readonly neighbors: readonly {
		/** 0 on top of it, 1 at the end of what it takes in. */
		readonly separation: number;
		/** Half turns from straight ahead, -1 to 1: 0.5 square to its right. */
		readonly bearing: number;
		readonly moving: Way;
	}[];
	/** 0 to 1: each neighbor's closeness, over the most it takes in. */
	readonly density: number;
}

const NOBODY: Others = { neighbors: [], density: 0 };

/** `v` held to `least`..1. What is no number counts as nothing. */
const held = (v: number | undefined, least: 0 | -1): number =>
	v === undefined || Number.isNaN(v) ? 0 : Math.min(1, Math.max(least, v));

const along = (a: Way, b: Way) => a.ahead * b.ahead + a.right * b.right;

/** `of` each neighbor, the closest counting the most, by how crowded it is: so one that comes into view starts from nothing. */
function amongst(
	{ neighbors, density }: Others,
	least: 0 | -1,
	of: (n: Others['neighbors'][number]) => number
): number {
	let sum = 0;
	let all = 0;
	for (const n of neighbors) {
		const close = 1 - held(n.separation, 0);
		sum += close * held(of(n), least);
		all += close;
	}
	return all > 0 ? (held(density, 0) * sum) / all : 0;
}

/** What `term` comes to for `c` before any weight: 0 to 1, but `crowd` -1 to 0 and `alignment` -1 to 1. */
export function cueOf(term: Term, c: Pick<Choice, 'cues' | 'toward'>, others: Others): number {
	if (term === 'crowd')
		return -amongst(others, 0, ({ bearing }) => {
			const a = bearing * Math.PI;
			return along({ ahead: Math.cos(a), right: Math.sin(a) }, c.toward);
		});
	if (term === 'alignment') return amongst(others, -1, ({ moving }) => along(moving, c.toward));
	return held(c.cues[term], 0);
}

/** One line of the sum. (Adding 0 makes a -0 a 0.) */
const lineOf = (w: Instincts, term: Term, c: Choice, others: Others): number =>
	w[term] * cueOf(term, c, others) + 0;

/** What `c` is worth by `w`, whether or not it is feasible. */
export const scoreOf = (w: Instincts, c: Choice, others: Others = NOBODY): number =>
	TERMS.reduce((sum, term) => sum + lineOf(w, term, c, others), 0);

/** Whether `a` is taken before `b` where they score the same. */
const before = (a: Choice, b: Choice): boolean =>
	(DOES.indexOf(a.does) - DOES.indexOf(b.does) || a.goal - b.goal) < 0;

/**
 * The one of `choices` it would rather, by `w`; null where none is feasible, and the
 * Scout does whatever it would have without this. The order they come in is nothing to it.
 */
export function choose(
	w: Instincts,
	choices: readonly Choice[],
	others: Others = NOBODY
): Choice | null {
	let best: Choice | null = null;
	let most = -Infinity;
	for (const c of choices) {
		if (!c.feasible) continue;
		const score = scoreOf(w, c, others);
		if (best && (score < most || (score === most && !before(c, best)))) continue;
		best = c;
		most = score;
	}
	return best;
}

/** Why: a choice, its score, and each term's part in it. */
export interface Explained {
	readonly choice: Choice;
	readonly score: number;
	readonly parts: Readonly<Record<Term, number>>;
}

/** What `choose` weighed, one for each of `choices`, for whoever asks. It never needs this itself. */
export const explain = (
	w: Instincts,
	choices: readonly Choice[],
	others: Others = NOBODY
): Explained[] =>
	choices.map((choice) => ({
		choice,
		score: scoreOf(w, choice, others),
		parts: Object.fromEntries(
			TERMS.map((term) => [term, lineOf(w, term, choice, others)])
		) as Record<Term, number>
	}));

/**
 * How far each weight may go, both ends included: what a mutation keeps to, and what a
 * table is refused for. None goes below 0, so which way a term pulls stays innate. The
 * last two go further because one neighbor right by it is only a quarter of a crowd.
 */
export const RANGES: Readonly<Record<Term, { readonly least: number; readonly most: number }>> =
	Object.freeze({
		contact: Object.freeze({ least: 0, most: 1 }),
		protoculture: Object.freeze({ least: 0, most: 1 }),
		evidence: Object.freeze({ least: 0, most: 1 }),
		tending: Object.freeze({ least: 0, most: 1 }),
		crowd: Object.freeze({ least: 0, most: 2 }),
		alignment: Object.freeze({ least: 0, most: 2 })
	});

/**
 * What a table says it is. Any change to what a term means or how they are summed is a new version.
 * 2 (#3507): `tending` is for any place on its rounds, not its plants alone. No table of version 1 was ever played.
 */
export const INSTINCT_SCHEMA = 'invid-scout-instincts';
export const INSTINCT_VERSION = 2;

/** Weights as they are kept in a file. */
export interface InstinctTable {
	readonly schema: typeof INSTINCT_SCHEMA;
	readonly version: typeof INSTINCT_VERSION;
	/** What it is called in a result. */
	readonly id: string;
	readonly weights: Instincts;
}

/**
 * Set by hand, to start from: about what a Scout as shipped cares for, in its order. With
 * a cell cracked open 40 m off, it leaves a quarry it sees past about 14 m for it (shipped:
 * 12, ./scout `SCOUT.sure`). Guesses (taste:pacing), not yet seen by David.
 */
export const REFERENCE: InstinctTable = Object.freeze({
	schema: INSTINCT_SCHEMA,
	version: INSTINCT_VERSION,
	id: 'reference',
	weights: Object.freeze({
		contact: 1,
		protoculture: 0.95,
		evidence: 0.6,
		tending: 0.35,
		crowd: 0.8,
		alignment: 0.3
	})
});

export type InstinctRead =
	| { readonly ok: true; readonly table: InstinctTable }
	| { readonly ok: false; readonly why: string };

const refused = (why: string): InstinctRead => ({ ok: false, why });

/** `raw`'s own fields if it has exactly `keys`, no more and no fewer; else what is wrong. */
export function fieldsOf(
	raw: unknown,
	keys: readonly string[],
	what: string
): Record<string, unknown> | string {
	if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return `${what} is no record`;
	const own = Reflect.ownKeys(raw);
	const extra = own.find((k) => typeof k !== 'string' || !keys.includes(k));
	if (extra !== undefined) return `${what} has an unknown key: ${String(extra)}`;
	const missing = keys.find((k) => !own.includes(k));
	if (missing !== undefined) return `${what} has no ${missing}`;
	return { ...raw };
}

/**
 * The table in `raw` (a file's parsed JSON), as a frozen copy, or why it is refused. It
 * mends nothing: a table that is not wholly right is no table, and a caller refused one
 * runs no experiment, but the Scout as shipped.
 */
export function readInstincts(raw: unknown): InstinctRead {
	const table = fieldsOf(raw, ['schema', 'version', 'id', 'weights'], 'the table');
	if (typeof table === 'string') return refused(table);
	const { schema, version, id } = table;
	if (schema !== INSTINCT_SCHEMA) return refused(`its schema is not ${INSTINCT_SCHEMA}`);
	if (version !== INSTINCT_VERSION) return refused(`its version is not ${INSTINCT_VERSION}`);
	if (typeof id !== 'string' || !id) return refused('its id is no name');
	const weights = fieldsOf(table.weights, TERMS, 'weights');
	if (typeof weights === 'string') return refused(weights);
	for (const term of TERMS) {
		const v = weights[term];
		const { least, most } = RANGES[term];
		if (typeof v !== 'number' || !(v >= least && v <= most))
			return refused(`${term} is not a number from ${least} to ${most}`);
	}
	return {
		ok: true,
		table: Object.freeze({
			schema: INSTINCT_SCHEMA,
			version: INSTINCT_VERSION,
			id,
			weights: Object.freeze(weights as Record<Term, number>)
		})
	};
}
