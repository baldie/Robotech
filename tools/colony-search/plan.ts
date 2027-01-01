/**
 * The colony's second search (#4068, ./README.md): its rules, settled before it ran. What it
 * tries, in what order, how two vectors are ranked and which one may be put forward. Pure: no
 * file, no clock, and nothing of the game but its tables. ./run plays it.
 *
 * It lives outside `src` and `tools/invid` on purpose: the study's lock pins a hash of those two.
 */
import { createHash } from 'node:crypto';
import { drawFrom } from '../../src/core/breach/random';
import { CURIOUS_RANGES, type Care } from '../../src/core/earth/colony/curiosity';
import { RANGES, type Term } from '../../src/core/earth/instincts';
import { SEARCHED } from '../invid/swarm/v2/pilot';
import { AXES, BARS, type Axis } from '../invid/swarm/v2/scorecard.plan';
import type { Guard } from '../invid/swarm/v2/scorecard.reduce';
import { HANDSET, type Weights } from '../invid/swarm/v2/trial.play';

export const sha = (text: string) => createHash('sha256').update(text).digest('hex');

export interface Plan {
	/** One search apart for each, by the seed of its random stream. */
	readonly seeds: readonly number[];
	readonly generations: number;
	/** In a generation, the hand-set one among them. */
	readonly vectors: number;
	/** The best kept as they are, and the best that are mutated. */
	readonly elites: number;
	readonly parents: number;
	/** A mutation's widest step, as a share of a weight's range, and what each generation makes of it. */
	readonly step: number;
	readonly cool: number;
	/** Development towns (from 0) where each search starts, how many a generation plays, and those of the runoff. */
	readonly from: readonly number[];
	readonly towns: number;
	readonly runoff: readonly [number, number];
	/** All sittings together, ms: both searches, the replay and the runoff. */
	readonly wallMs: number;
	/** The generation that is played again from its checkpoint: which search, and which of its generations. */
	readonly replay: readonly [number, number];
}
/** ../invid/swarm/colony-v2.md section 9's least, with v1's own way of breeding (../invid/swarm/optimize.ts). */
export const PLAN: Plan = {
	...{ seeds: [4068, 8604], generations: 5, vectors: 8, elites: 2, parents: 3 },
	...{ step: 0.35, cool: 0.8, from: [0, 6], towns: 2, runoff: [16, 24] },
	...{ wallMs: 2 * 3_600_000, replay: [1, 3] }
};
/** To see that it all works. Its scores decide nothing. */
export const SMOKE: Plan = {
	...{ ...PLAN, seeds: [1, 2], generations: 2, vectors: 3, elites: 1, parents: 1 },
	...{ from: [22, 23], towns: 1, runoff: [23, 24], wallMs: 900_000, replay: [1, 1] }
};

/** The towns of generation `g` of search `s`, out of `names`. */
export const townsOf = (plan: Plan, names: readonly string[], s: number, g: number) =>
	Array.from({ length: plan.towns }, (_, k) => {
		return names[(plan.from[s]! + g * plan.towns + k) % names.length]!;
	});

// ---- Vectors ----

/** One population's weights, in the order of `SEARCHED`. */
export type Vector = readonly number[];
const split = (p: string) => p.split('.') as ['curious' | 'table', string];
export const ENDS = SEARCHED.map((p) => {
	const [table, name] = split(p);
	return table === 'curious' ? CURIOUS_RANGES[name as Care] : RANGES[name as Term];
});
export const REFERENCE_VECTOR: Vector = SEARCHED.map((p) => {
	const [table, name] = split(p);
	return (HANDSET[table]!.weights as Readonly<Record<string, number>>)[name]!;
});
export const keyOf = (v: Vector) => sha(JSON.stringify(['colony-v2', SEARCHED, v])).slice(0, 12);

/** `v` as the game reads it. What is not searched stays as the hand set it; the hand's own is the hand's own table. */
export function weightsFor(v: Vector): Weights {
	const key = keyOf(v);
	if (key === keyOf(REFERENCE_VECTOR)) return HANDSET;
	const of = (table: 'curious' | 'table') =>
		Object.fromEntries(
			SEARCHED.flatMap((p, k) => (split(p)[0] === table ? [[split(p)[1], v[k]!]] : []))
		);
	const { table, curious } = HANDSET;
	return {
		table: { ...table, id: `v2-${key}`, weights: { ...table.weights, ...of('table') } },
		curious: { ...curious!, id: `v2-${key}`, weights: { ...curious!.weights, ...of('curious') } }
	};
}

// ---- Breeding ----

/** Weights are whole ten-thousandths, so that the same is the same. */
const GRAIN = 1e4;
const grained = (n: number) => Math.round(n * GRAIN) / GRAIN;
class Stream {
	constructor(public state: number) {}
	next(): number {
		const { value, next } = drawFrom(this.state);
		this.state = next;
		return value;
	}
}
const anywhere = (rnd: Stream): Vector =>
	ENDS.map(({ least, most }) => grained(least + rnd.next() * (most - least)));
/** `v` with about half its weights moved, at least one, each by up to `step` of its range. */
function mutate(v: Vector, step: number, rnd: Stream): Vector {
	const sure = Math.floor(rnd.next() * v.length);
	return v.map((was, k) => {
		// All are drawn whether or not they are used, so that each takes its turn in the stream.
		const [on, a, b] = [rnd.next() < 0.5, rnd.next(), rnd.next()];
		if (!on && k !== sure) return was;
		const { least, most } = ENDS[k]!;
		const to = was + (a + b - 1) * step * (most - least);
		// Past an end it turns back, and does not pile up there.
		const back = to < least ? 2 * least - to : to > most ? 2 * most - to : to;
		return grained(Math.min(most, Math.max(least, back)));
	});
}

export interface Candidate {
	readonly key: string;
	readonly vector: Vector;
	readonly lineage: {
		readonly how: 'reference' | 'random' | 'mutation';
		/** The generation it was made in, and what it was made from. */
		readonly born: number;
		readonly from: string | null;
	};
}
/** What one vector's runs came to. */
export interface Result {
	/** The composite; null for one with a run missing, broken or doing what none may. */
	readonly score: number | null;
	readonly why: readonly string[];
	readonly axes: Readonly<Partial<Record<Axis, number>>>;
	/** Each guardrail less Directed's on the same cases. */
	readonly guards: Readonly<Partial<Record<keyof Guard, number>>>;
	/** Of every run of it, by the runs' own digests. */
	readonly digest: string;
}
export type Scored = Candidate & Result;
export interface Generation {
	readonly generation: number;
	readonly towns: readonly string[];
	/** The random stream after its vectors were drawn. */
	readonly rng: number;
	/** Vectors drawn again because they had been tried before. */
	readonly duplicates: number;
	/** The best first. */
	readonly ranked: readonly Scored[];
}

/** The next generation: the hand-set one, the last one's best as they are, and new ones never tried in this search. */
export function populate(plan: Plan, history: readonly Generation[], rng: number) {
	const g = history.length;
	const rnd = new Stream(rng);
	const tried = new Set(history.flatMap((h) => h.ranked.map((c) => c.key)));
	const reference: Candidate = {
		...{ key: keyOf(REFERENCE_VECTOR), vector: REFERENCE_VECTOR },
		lineage: { how: 'reference', born: 0, from: null }
	};
	const last = (history.at(-1)?.ranked ?? []).filter((c) => c.score !== null);
	const kept = last
		.filter((c) => c.key !== reference.key)
		.slice(0, plan.elites)
		.map(({ key, vector, lineage }): Candidate => ({ key, vector, lineage }));
	const population = [reference, ...kept];
	tried.add(reference.key);
	const parents = last.length ? last.slice(0, plan.parents) : [reference];
	const step = plan.step * plan.cool ** g;
	let duplicates = 0;
	for (let tries = 0; population.length < plan.vectors; tries++) {
		if (tries > 1000) throw new Error('No new vector to be had');
		// The first generation looks both round the hand-set one and everywhere else.
		const random = g === 0 && population.length % 2 === 0;
		const from = parents[Math.floor(rnd.next() * parents.length)]!;
		const vector = random ? anywhere(rnd) : mutate(from.vector, step, rnd);
		const key = keyOf(vector);
		if (tried.has(key)) {
			duplicates++;
			continue;
		}
		tried.add(key);
		const lineage = random
			? ({ how: 'random', born: g, from: null } as const)
			: ({ how: 'mutation', born: g, from: from.key } as const);
		population.push({ key, vector, lineage });
	}
	return { population, duplicates, rng: rnd.state };
}

// ---- Ranking ----

const TIE = 1e-6;
/** How far past its band each guardrail is, together: 0 inside all of them. Two-sided, so neither harder nor easier pays. */
export const drift = (guards: Result['guards']) =>
	(Object.entries(guards) as [keyof Guard, number][]).reduce(
		(sum, [g, d]) => sum + Math.max(0, Math.abs(d) - BARS.guard[g]),
		0
	);
const farFromReference = (v: Vector) =>
	v.reduce((sum, n, k) => {
		const { least, most } = ENDS[k]!;
		return sum + ((n - REFERENCE_VECTOR[k]!) / (most - least)) ** 2;
	}, 0);

/** The better first: score, then less drift in difficulty, then nearer the hand-set one, then the smaller first number. */
export function rank(a: Scored, b: Scored): number {
	if (a.score === null || b.score === null)
		return Number(a.score === null) - Number(b.score === null);
	const by = [
		Math.round(b.score / TIE) - Math.round(a.score / TIE),
		drift(a.guards) - drift(b.guards),
		farFromReference(a.vector) - farFromReference(b.vector),
		...a.vector.map((n, k) => n - b.vector[k]!)
	];
	return by.find((d) => d !== 0) ?? 0;
}

/** The one a search sends to the runoff: the best of its last whole generation, if it scored more than the hand-set one there. */
export function finalistOf(history: readonly Generation[]): Scored | null {
	const ranked = history.at(-1)?.ranked ?? [];
	const hand = ranked.find((c) => c.lineage.how === 'reference')?.score ?? null;
	const [best] = ranked;
	return best && hand !== null && best.score !== null && best.score - hand > TIE ? best : null;
}

/** Why `c` may not be shown a kept town, by the means of the runoff: the study's own bars against Directed, and better than the hand. */
export function barredBy(c: Result, directed: Result, hand: Result): string[] {
	if (c.score === null || directed.score === null || hand.score === null)
		return ['its runs are not whole', ...c.why, ...directed.why, ...hand.why];
	const out: string[] = [];
	if (c.score - directed.score < BARS.gain) out.push(`no gain of ${BARS.gain} over Directed`);
	if (c.score - hand.score <= TIE) out.push('no better than the hand-set one');
	for (const a of AXES)
		if ((c.axes[a] ?? 0) - (directed.axes[a] ?? 0) < -BARS.axis) out.push(`${a} is worse`);
	for (const [g, d] of Object.entries(c.guards) as [keyof Guard, number][])
		if (Math.abs(d) > BARS.guard[g]) out.push(`${g}: another difficulty (${d.toFixed(3)})`);
	return out;
}
/** At most one of the finalists: of those not barred, the best ranked. */
export const pickOf = (all: readonly Scored[], directed: Result, hand: Result): Scored | null =>
	[...all].sort(rank).find((c) => !barredBy(c, directed, hand).length) ?? null;
