/**
 * What a Scout does about the thing it has its mind on (#4059, ./attention): the one new
 * choice of the colony's, made as ./../instincts makes the others. A plain sum of how much it
 * cares (a weight) by what it has perceived (0 to 1), and the most is what it does.
 *
 * By Decision 0021 it only weighs. What it could do is ./../scout's own (stand and look, walk
 * where its ground lets it, carry on), and whether it may is ./attend's. The six numbers of
 * `Curious` are all there is to tune, the one table for every Scout.
 */
import { cueOf, fieldsOf, type Way } from '../instincts';
import type { NeighborView } from '../neighbors';
import type { OpenGround, Spot } from '../openGround';
import type { Scout } from '../scout';
import {
	ACTS,
	settled,
	type Act,
	type Attention,
	type Doing,
	type Ended,
	type Focus
} from './attention';

/** What it goes by. */
export const CARES = [
	/** For a look from where it stands: how strong and how new the thing is. */
	'glance',
	/** For going to see: the same, the more while there is still something of it to see. */
	'probe',
	/** Against going to see: how far it is. */
	'stretch',
	/** For drawing off: the same, by how close it is. */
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
	const refused = (why: string): CuriousRead => ({ ok: false, why });
	const table = fieldsOf(raw, ['schema', 'version', 'id', 'weights'], 'the table');
	if (typeof table === 'string') return refused(table);
	const { schema, version, id } = table;
	if (schema !== CURIOUS_SCHEMA) return refused(`its schema is not ${CURIOUS_SCHEMA}`);
	if (version !== CURIOUS_VERSION) return refused(`its version is not ${CURIOUS_VERSION}`);
	if (typeof id !== 'string' || !id) return refused('its id is no name');
	const weights = fieldsOf(table.weights, CARES, 'weights');
	if (typeof weights === 'string') return refused(weights);
	for (const care of CARES) {
		const v = weights[care];
		const { least, most } = CURIOUS_RANGES[care];
		if (typeof v !== 'number' || !(v >= least && v <= most))
			return refused(`${care} is not a number from ${least} to ${most}`);
	}
	const own = Object.freeze(weights as Record<Care, number>);
	return { ok: true, table: Object.freeze({ schema, version, id, weights: own }) };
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

const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);

/** The way from `s` to `to`, by the way it faces. */
function wayTo({ position, heading }: Scout, to: Spot): Way {
	const [x, z] = [to.x - position.x, to.z - position.z];
	const d = Math.hypot(x, z);
	if (d < 1e-6) return { ahead: 0, right: 0 };
	const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
	return { ahead: (x * sin + z * cos) / d, right: (x * cos - z * sin) / d };
}

/** Why it could not walk to `to`; undefined when it can. */
function barred(here: Spot, to: Spot, ground: OpenGround): string | undefined {
	const way = ground.way(here, to);
	if (apart(way.at(-1) ?? here, to) > CURIOUS.there) return 'no way there';
	const long = way.reduce((d, p, k) => d + apart(p, k ? way[k - 1]! : here), 0);
	return long > CURIOUS.roundabout * apart(here, to) + CURIOUS.away ? 'too far round' : undefined;
}

/** All it could do about `focus`, one of each of `ACTS`, those it cannot or has done with them. */
export function optionsFor(
	s: Scout,
	{ where, salience, novel, last, tried }: Focus,
	ground: OpenGround,
	tick: number,
	view: NeighborView
): Option[] {
	const here = s.position;
	const surprise = salience * novel;
	const d = where.kind === 'patch' ? apart(here, where) : Infinity;
	/** `by` m from the thing, on this side of it. */
	const offBy = (by: number): Spot => {
		if (where.kind !== 'patch') return here;
		const k = d < 1e-6 ? 0 : by / d;
		return ground.free({
			x: where.x + (here.x - where.x) * k,
			z: where.z + (here.z - where.z) * k
		});
	};
	const company = (to: Spot) => {
		const c = { cues: {}, toward: wayTo(s, to) };
		return cueOf('alignment', c, view) + cueOf('crowd', c, view);
	};
	/** One that goes to `to`, if nothing said so far is against it. */
	const going = (does: Act, no: string | undefined, by: number, cues: Option['cues']): Option => {
		if (tried.includes(does)) no = 'done already';
		else if (where.kind !== 'patch') no = 'only a direction';
		else if (s.roof !== undefined) no = 'on a roof';
		if (no) return { does, feasible: false, why: no, cues };
		const to = offBy(by);
		const why = barred(here, to, ground);
		return {
			...{ does, feasible: !why, to },
			...(why ? { why } : {}),
			cues: { ...cues, company: company(to) }
		};
	};
	const glanced = tried.includes('glance');
	return [
		{ does: 'carry on', feasible: true, cues: { habit: s.mind.tends ? 1 : 0.5 } },
		{
			...{ does: 'glance', feasible: !glanced, cues: { glance: surprise } },
			...(glanced ? { why: 'done already' } : {})
		},
		going('inspect', d > CURIOUS.furthest ? 'too far' : undefined, Math.min(d, CURIOUS.off), {
			probe: surprise * (tick - last <= 1 ? 1 : 0.5),
			stretch: -Math.min(1, d / CURIOUS.furthest)
		}),
		going('withdraw', d >= CURIOUS.close ? 'not close' : undefined, d + CURIOUS.away, {
			alarm: surprise * Math.max(0, 1 - d / CURIOUS.close)
		})
	];
}

/** What `o` comes to by `w`. */
export const worthOf = (w: Curious, { cues }: Option): number =>
	CARES.reduce((sum, c) => sum + w[c] * (cues[c] ?? 0), 0);

/** The one of `options` it would rather, by `w`; the first of `ACTS` of two alike. */
export function pickAct(w: Curious, options: readonly Option[]): Option | null {
	let best: Option | null = null;
	for (const o of [...options].sort((a, b) => ACTS.indexOf(a.does) - ACTS.indexOf(b.does)))
		if (o.feasible && (!best || worthOf(w, o) > worthOf(w, best))) best = o;
	return best;
}

/** `was`, a tick on in what it is doing: as it was, or done with that (`ended`). */
export function goOn(was: Attention, s: Scout, tick: number): Attention {
	const { doing, focus } = was;
	if (!doing || !focus) return was;
	const { does, since, to } = doing;
	const over = (how: Ended): Attention => {
		const { doing: _, ...rest } = was;
		void _;
		return {
			...rest,
			focus: { ...focus, tried: [...focus.tried, does] },
			ended: { how, at: tick }
		};
	};
	if (!to) return tick - since >= CURIOUS.glance ? over('done') : was;
	// Been there, and nothing came of it.
	const { there } = doing;
	if (there !== undefined)
		return tick - there >= CURIOUS.stands ? settled(over('done'), tick) : was;
	const d = apart(s.position, to);
	const on = (more: Partial<Doing>): Attention => ({ ...was, doing: { ...doing, ...more } });
	if (d <= CURIOUS.there) return on({ there: tick });
	if (tick - since >= CURIOUS.longest) return over('failed');
	if (doing.best === undefined || d < doing.best - CURIOUS.gain)
		return on({ best: d, bestAt: tick });
	return tick - doing.bestAt! >= CURIOUS.noNearer ? over('failed') : was;
}
