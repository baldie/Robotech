import { describe, expect, it } from 'vitest';
import { INVID_SCOUT } from '../guide/skill';
import { closeness, FEEL, feltFrom } from './feel';
import {
	choose,
	DOES,
	explain,
	INSTINCT_VERSION,
	RANGES,
	readInstincts,
	REFERENCE,
	scoreOf,
	TERMS,
	type Choice,
	type Does,
	type Instincts,
	type Others,
	type Way
} from './instincts';
import { SCOUT } from './scout';
import { apart, at } from './scout.checks';

const W = REFERENCE.weights;
const ZERO = Object.fromEntries(TERMS.map((t) => [t, 0])) as unknown as Instincts;
const AHEAD: Way = { ahead: 1, right: 0 };
const RIGHT: Way = { ahead: 0, right: 1 };
const LEFT: Way = { ahead: 0, right: -1 };
const HERE: Way = { ahead: 0, right: 0 };

const choice = (does: Does, cues: Choice['cues'] = {}, more: Partial<Choice> = {}): Choice => ({
	does,
	goal: 0,
	feasible: true,
	cues,
	toward: AHEAD,
	...more
});
/** Others as ./neighbors tells of them: at most four, 30 m. */
const seen = (...neighbors: Others['neighbors']): Others => ({
	neighbors,
	density: neighbors.reduce((sum, n) => sum + (1 - n.separation) / 4, 0)
});
const one = (bearing: number, moving: Way = HERE, separation = 0.2) =>
	seen({ separation, bearing, moving });

/** `v` and all in it, frozen. */
function frozen<T>(v: T): T {
	if (typeof v === 'object' && v !== null) Object.values(Object.freeze(v)).forEach(frozen);
	return v;
}
/** Every order of `all`. */
const orders = <T>(all: readonly T[]): T[][] =>
	all.length < 2
		? [[...all]]
		: all.flatMap((v, k) => orders(all.filter((_, i) => i !== k)).map((rest) => [v, ...rest]));

describe('which it would rather (#3505)', () => {
	it('takes the highest score that is feasible, and never one that is not', () => {
		const chase = choice('chase', { contact: 1 });
		const search = choice('search', { evidence: 0.5 });
		const walk = choice('walk');
		expect(choose(W, [walk, search, chase])).toBe(chase);
		expect(choose(W, [walk, search, { ...chase, feasible: false }])).toBe(search);
	});

	it('has no choice where there is none it can take', () => {
		expect(choose(W, [])).toBeNull();
		expect(choose(W, [choice('chase', { contact: 1 }, { feasible: false })])).toBeNull();
		expect(choose(ZERO, [choice('walk', {}, { feasible: false })])).toBeNull();
	});

	it('takes the only one it can, though all is against it', () => {
		const walk = choice('walk');
		expect(scoreOf(W, walk, one(0))).toBeLessThan(0);
		expect(choose(W, [walk], one(0))).toBe(walk);
	});

	it('settles a tie the same way whatever order they come in', () => {
		const tied = [
			choice('search', { evidence: 0.5 }, { goal: 7 }),
			choice('search', { evidence: 0.5 }, { goal: 3 }),
			choice('search', { evidence: 0.5 }, { goal: 11 }),
			choice('tend', { evidence: 0.5 }, { goal: 1 })
		];
		for (const order of orders(tied)) expect(choose(W, order)).toBe(tied[1]);
	});

	it('caring for nothing, takes the first in the shipped order, and scores all 0', () => {
		const all = DOES.map((does) => choice(does, { contact: 1, tending: 0.5 }));
		for (const c of all) expect(scoreOf(ZERO, c, one(0, AHEAD))).toBe(0);
		expect(choose(ZERO, [...all].reverse(), one(0, AHEAD))).toBe(all[0]);
	});
});

describe('each term by itself (#3505)', () => {
	const only = (term: keyof Instincts): Instincts => ({ ...ZERO, [term]: 1 });
	const rises = (scores: number[]) =>
		scores.slice(1).forEach((v, k) => expect(v).toBeGreaterThan(scores[k]!));
	const steps = [0, 0.25, 0.5, 0.75, 1];

	it.each(['contact', 'protoculture', 'evidence', 'tending'] as const)(
		'%s counts for more the more there is of it, and the more it matters',
		(term) => {
			rises(steps.map((v) => scoreOf(only(term), choice('walk', { [term]: v }))));
			rises(steps.map((v) => scoreOf({ ...W, [term]: v }, choice('walk', { [term]: 0.5 }))));
			// ...and nothing else does.
			const rest = { contact: 1, protoculture: 1, evidence: 1, tending: 1, [term]: 0 };
			expect(scoreOf(only(term), choice('walk', rest), one(0, AHEAD))).toBe(0);
		}
	);

	it('a crowd counts against the way it stands, the nearer and the more of them the worse', () => {
		const w = only('crowd');
		const score = (others: Others, toward = AHEAD) =>
			scoreOf(w, choice('walk', {}, { toward }), others);
		rises([0, 0.25, 0.5, 0.75].map((d) => score(one(0, HERE, d))));
		const [n] = one(0).neighbors;
		rises([score(seen(n!, n!, n!)), score(seen(n!, n!)), score(seen(n!)), score(seen())]);
		// Half a turn is 1: 0.5 is to its right, -0.5 to its left.
		expect(score(one(0.5), RIGHT)).toBeLessThan(-0.1);
		expect(score(one(-0.5), RIGHT)).toBe(0);
		expect(score(one(1), AHEAD)).toBe(0);
		expect(score(one(0), HERE), 'there already').toBe(0);
	});

	it('others moving count for going their way, and against going the other', () => {
		const w = only('alignment');
		const score = (moving: Way) => scoreOf(w, choice('walk'), one(0.5, moving));
		rises([{ ahead: -1, right: 0 }, HERE, { ahead: 0.6, right: 0.8 }, AHEAD].map(score));
		expect(score(RIGHT)).toBe(0);
	});

	it('one at the very end of what it takes in changes nothing, so none comes in with a jump', () => {
		const walk = choice('walk');
		expect(scoreOf(W, walk, one(0, AHEAD, 1))).toBe(scoreOf(W, walk));
		expect(Math.abs(scoreOf(W, walk, one(0, AHEAD, 0.999)))).toBeLessThan(0.001);
	});
});

describe('its arithmetic (#3505)', () => {
	it('is exactly what it is alone, with nobody in sight', () => {
		const cues = { contact: 0.1, protoculture: 0.7, evidence: 1 / 3, tending: 0.2 };
		const all = DOES.map((does, k) =>
			choice(does, cues, { goal: k, toward: k % 2 ? LEFT : AHEAD })
		);
		const nobody = { neighbors: [], density: 0 };
		expect(explain(W, all, nobody)).toStrictEqual(explain(W, all));
		expect(choose(W, all, nobody)).toBe(choose(W, all));
		// The same as with no care for the others at all.
		const alone = { ...W, crowd: 0, alignment: 0 };
		for (const c of all) expect(scoreOf(W, c, nobody)).toBe(scoreOf(alone, c, one(0, AHEAD)));
	});

	it('stays finite and in bounds whatever it is told', () => {
		const wild = [NaN, Infinity, -Infinity, 1e308, -1e308, -1];
		const w = Object.fromEntries(TERMS.map((t) => [t, RANGES[t].most])) as unknown as Instincts;
		const most = TERMS.reduce((sum, t) => sum + RANGES[t].most, 0);
		for (const v of wild) {
			const c = choice(
				'walk',
				{ contact: v, protoculture: v, evidence: v, tending: v },
				{ toward: { ahead: v, right: v } }
			);
			const others = {
				neighbors: [{ separation: v, bearing: v, moving: { ahead: v, right: -v } }],
				density: v
			};
			for (const { score, parts } of explain(w, [c], others))
				for (const n of [score, ...Object.values(parts)]) {
					expect(Number.isFinite(n), `${v}`).toBe(true);
					expect(Math.abs(n)).toBeLessThanOrEqual(most);
				}
		}
	});

	it('explains a score by parts that add up to it', () => {
		const c = choice('tend', { tending: 0.8, evidence: 0.1 });
		const [why] = explain(W, [c], one(0.1, AHEAD));
		expect(why!.score).toBe(scoreOf(W, c, one(0.1, AHEAD)));
		expect(Object.values(why!.parts).reduce((a, b) => a + b, 0)).toBeCloseTo(why!.score, 12);
		expect(why!.parts.tending).toBeCloseTo(0.28);
		expect(why!.parts.crowd).toBeLessThan(0);
		expect(why!.parts.alignment).toBeGreaterThan(0);
	});

	it('changes nothing it is given, and what one Scout asked is nothing to the next', () => {
		const mine = frozen([choice('tend', { tending: 1 }), choice('walk', {}, { goal: 2 })]);
		const theirs = frozen([choice('chase', { contact: 1 }), choice('search', { evidence: 1 })]);
		const others = frozen(one(0, AHEAD));
		const first = explain(W, mine, others);
		const took = choose(W, mine, others);
		for (let k = 0; k < 5; k++) choose(W, theirs, one(0.5));
		expect(choose(W, mine, others)).toBe(took);
		expect(explain(W, mine, others)).toStrictEqual(first);
	});
});

describe('one Scout, and what it perceives (#3505)', () => {
	const ME = at(0, 0, SCOUT.eye);
	/** A pilot on foot in its sight `far` m ahead, and a cell cracked open 40 m to its right. */
	const torn = (far: number) => {
		const cell = feltFrom(ME, [
			{ at: at(40, 0, SCOUT.eye), reach: FEEL.engine, runs: true, loose: true }
		]);
		const contact = 1 - apart(ME, at(0, far)) / INVID_SCOUT.sight.foot;
		return [
			choice('chase', { contact }),
			choice('feel', { protoculture: closeness(ME, cell!) }, { toward: RIGHT })
		];
	};

	it('leaves a pilot far off for a cracked cell, and not one close by', () => {
		expect(choose(W, torn(30))!.does).toBe('feel');
		expect(choose(W, torn(SCOUT.sure - 2))!.does).toBe('chase');
	});

	it('goes to another plant where it sees one of the others by the nearer', () => {
		// The one on its left it has left a little longer.
		const plants = [
			choice('tend', { tending: 0.6 }, { goal: 4, toward: LEFT }),
			choice('tend', { tending: 0.5 }, { goal: 9, toward: RIGHT })
		];
		expect(choose(W, plants)!.goal).toBe(4);
		expect(choose(W, plants, one(-0.5))!.goal).toBe(9);
		// Behind it, that same Scout is in the way of neither.
		expect(choose(W, plants, one(1))!.goal).toBe(4);
	});
});

describe('a table of weights (#3505)', () => {
	const file = (): Record<string, unknown> & { weights: Record<string, unknown> } =>
		JSON.parse(JSON.stringify(REFERENCE));
	const weights = (more: Record<string, unknown>) => {
		const f = file();
		return { ...f, weights: { ...f.weights, ...more } };
	};
	const without = (of: Record<string, unknown>, key: string) =>
		Object.fromEntries(Object.entries(of).filter(([k]) => k !== key));

	it('reads the reference back from a file as it was', () => {
		expect(readInstincts(file())).toStrictEqual({ ok: true, table: REFERENCE });
	});

	it('takes either end of each range', () => {
		for (const term of TERMS)
			for (const v of [RANGES[term].least, RANGES[term].most])
				expect(readInstincts(weights({ [term]: v })).ok, `${term} ${v}`).toBe(true);
	});

	it('keeps a frozen copy of its own', () => {
		const raw = file();
		const read = readInstincts(raw);
		raw.weights.contact = 0;
		if (!read.ok) throw new Error(read.why);
		expect(read.table.weights.contact).toBe(W.contact);
		for (const v of [read.table, read.table.weights, REFERENCE, W, RANGES, RANGES.crowd])
			expect(Object.isFrozen(v)).toBe(true);
	});

	it.each<[string, unknown, RegExp]>([
		['nothing', undefined, /no record/],
		['null', null, /no record/],
		['a list', [REFERENCE], /no record/],
		['text not yet parsed', JSON.stringify(REFERENCE), /no record/],
		['another schema', { ...file(), schema: 'regult-gen3' }, /schema/],
		['a later version', { ...file(), version: INSTINCT_VERSION + 1 }, /version/],
		['a version in text', { ...file(), version: `${INSTINCT_VERSION}` }, /version/],
		['no name', { ...file(), id: '' }, /id/],
		['an unknown key', { ...file(), notes: 'x' }, /unknown key: notes/],
		['a missing key', without(file(), 'version'), /no version/],
		['no weights', { ...file(), weights: null }, /no record/],
		['weights in a list', { ...file(), weights: [1, 1, 1, 1, 1, 1] }, /no record/],
		['an unknown weight', weights({ flank: 0.5 }), /unknown key: flank/],
		['a missing weight', { ...file(), weights: without(file().weights, 'crowd') }, /no crowd/],
		['a weight in text', weights({ crowd: '0.5' }), /crowd/],
		['a weight of null', weights({ crowd: null }), /crowd/],
		['a weight of NaN', weights({ crowd: NaN }), /crowd/],
		['a weight without end', weights({ crowd: Infinity }), /crowd/],
		['a weight below its range', weights({ contact: -0.01 }), /contact/],
		['a weight above its range', weights({ contact: 1.01 }), /contact/]
	])('refuses %s, and says why', (_, raw, why) => {
		const read = readInstincts(raw);
		expect(read.ok).toBe(false);
		if (!read.ok) expect(read.why).toMatch(why);
	});
});
