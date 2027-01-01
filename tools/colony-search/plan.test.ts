// The rules of the colony's second search (#4068): what it breeds, how it ranks, whom it puts forward.
import { describe, expect, it } from 'vitest';
import { readCurious } from '../../src/core/earth/colony/curiosity';
import { readInstincts, REFERENCE } from '../../src/core/earth/instincts';
import { SEARCHED } from '../invid/swarm/v2/pilot';
import { lockHash } from '../invid/swarm/v2/scorecard.manifest';
import { fitCases, townNames } from '../invid/swarm/v2/scorecard.plan';
import { HANDSET } from '../invid/swarm/v2/trial.play';
import { LOCK, lockFaults, readLock } from './lock';
import {
	barredBy,
	drift,
	ENDS,
	finalistOf,
	keyOf,
	PLAN,
	pickOf,
	populate,
	rank,
	REFERENCE_VECTOR,
	townsOf,
	weightsFor,
	type Candidate,
	type Generation,
	type Result,
	type Scored
} from './plan';
import results from './results.json';

const DEV = townNames('development');
const result = (score: number | null, more: Partial<Result> = {}): Result => ({
	...{ score, why: [], axes: {}, guards: {}, digest: '', ...more }
});
/** Likes a small `stretch`, and nothing else: enough to see whether anything is learned. */
const toy = (c: Candidate): Scored => ({ ...c, ...result(1 - c.vector[2]!) });
function evolve(seed: number, generations: number, from: readonly Generation[] = []) {
	const history = [...from];
	while (history.length < generations) {
		const next = populate(PLAN, history, history.at(-1)?.rng ?? seed);
		const g = history.length;
		const ranked = next.population.map(toy).sort(rank);
		history.push({ generation: g, towns: [], rng: next.rng, duplicates: 0, ranked });
	}
	return history;
}

describe('the plan', () => {
	it('is the least the study asks for, and no more', () => {
		expect(PLAN.seeds).toHaveLength(2);
		expect([PLAN.generations, PLAN.vectors, PLAN.towns, PLAN.wallMs]).toEqual([5, 8, 2, 7_200_000]);
	});
	it('plays development towns alone, other ones each generation, and keeps the runoff’s apart', () => {
		const runoff = new Set(DEV.slice(...PLAN.runoff));
		expect(runoff.size).toBe(8);
		for (const s of [0, 1]) {
			const own = Array.from({ length: 5 }, (_, g) => townsOf(PLAN, DEV, s, g)).flat();
			expect(new Set(own).size).toBe(10);
			expect(own.some((t) => runoff.has(t))).toBe(false);
			expect(fitCases(own).every((c) => c.split === 'development')).toBe(true);
		}
	});
});

describe('a vector', () => {
	it('is the eleven weights the pilot found alive, and the hand’s own is the hand’s own table', () => {
		expect(SEARCHED).toHaveLength(11);
		expect(weightsFor(REFERENCE_VECTOR)).toBe(HANDSET);
	});
	it('is a legal table, with what is not searched as it was', () => {
		for (const { vector } of evolve(7, 3).flatMap((g) => g.ranked)) {
			const { table, curious } = weightsFor(vector);
			expect(readInstincts(table).ok && readCurious(curious).ok).toBe(true);
			expect(table.weights.protoculture).toBe(REFERENCE.weights.protoculture);
			vector.forEach((n, k) => {
				expect(n).toBeGreaterThanOrEqual(ENDS[k]!.least);
				expect(n).toBeLessThanOrEqual(ENDS[k]!.most);
			});
		}
	});
});

describe('a search', () => {
	it('has the hand-set one in every generation, keeps its best and tries nothing twice', () => {
		const history = evolve(4068, 5);
		const fresh = history.flatMap((g) =>
			g.ranked.filter((c) => c.lineage.how !== 'reference' && c.lineage.born === g.generation)
		);
		expect(new Set(fresh.map((c) => c.key)).size).toBe(fresh.length);
		expect(fresh).toHaveLength(7 + 4 * 5);
		for (const g of history) {
			expect(new Set(g.ranked.map((c) => c.key)).size).toBe(8);
			expect(g.ranked.some((c) => c.key === keyOf(REFERENCE_VECTOR))).toBe(true);
		}
		const tops = history.map((g) => g.ranked[0]!.score!);
		expect(tops).toEqual([...tops].sort((a, b) => a - b));
		expect(tops.at(-1)).toBeGreaterThan(0.7);
	});
	it('goes on from a checkpoint as it did, and otherwise by another seed', () => {
		const whole = evolve(4068, 5);
		expect(evolve(4068, 5, JSON.parse(JSON.stringify(whole.slice(0, 3))))).toEqual(whole);
		expect(evolve(8604, 1)).not.toEqual(whole.slice(0, 1));
	});
	it('breeds from none without a score', () => {
		const [first] = evolve(1, 1);
		const bad = first!.ranked[0]!;
		const ranked = first!.ranked.map((c) => (c === bad ? { ...c, score: null } : c)).sort(rank);
		expect(ranked.at(-1)!.key).toBe(bad.key);
		const next = populate(PLAN, [{ ...first!, ranked }], first!.rng).population;
		expect(next.some((c) => c.key === bad.key || c.lineage.from === bad.key)).toBe(false);
	});
});

describe('who is put forward', () => {
	const [g] = evolve(3, 1);
	const other = (k: number, r: Result): Scored => ({
		...g!.ranked.filter((c) => c.lineage.how !== 'reference')[k]!,
		...r
	});
	const hand: Scored = {
		...{ ...g!.ranked.find((c) => c.lineage.how === 'reference')!, ...result(0.8) }
	};
	const directed = result(0.3);

	it('pays nothing for another difficulty, harder or easier', () => {
		expect(drift({ damaged: 0.04, duration: -0.09 })).toBe(0);
		expect(drift({ damaged: 0.15 })).toBeCloseTo(drift({ damaged: -0.15 }));
		const [even, hard] = [
			other(0, result(0.9)),
			other(1, result(0.9, { guards: { damaged: 0.2 } }))
		];
		expect([hard, even].sort(rank)[0]).toBe(even);
	});
	it('wants the last generation’s best to have beaten the hand there', () => {
		const last = (...ranked: Scored[]): Generation[] => [{ ...g!, ranked: ranked.sort(rank) }];
		expect(finalistOf(last(hand, other(0, result(0.9))))?.score).toBe(0.9);
		expect(finalistOf(last(hand, other(0, result(0.8))))).toBeNull();
		expect(finalistOf([])).toBeNull();
	});
	it('bars one that loses an axis, changes the difficulty, or is no better', () => {
		const bar = (r: Result) => barredBy(r, directed, hand);
		expect(bar(result(0.9))).toEqual([]);
		expect(bar(result(0.8))).toHaveLength(1);
		expect(bar(result(null, { why: ['gone'] }))).toContain('gone');
		expect(bar(result(0.9, { guards: { escaped: -0.06 } }))).toHaveLength(1);
		const worse = barredBy(
			result(0.9, { axes: { adaptive: 0.4 } }),
			result(0.3, { axes: { adaptive: 0.5 } }),
			hand
		);
		expect(worse).toEqual(['adaptive is worse']);
	});
	it('puts one forward at the most, and nobody if all are barred', () => {
		const [good, best, off] = [
			other(0, result(0.85)),
			other(1, result(0.9)),
			other(2, result(0.95, { guards: { contact: 0.1 } }))
		];
		expect(pickOf([good, off, best], directed, hand)).toBe(best);
		expect(pickOf([off], directed, hand)).toBeNull();
	});
});

it('refuses a lock that does not hold: every pin that moved is named', () => {
	// Whichever lock the study has by then.
	const lock = readLock('tools/invid/swarm/v2/scorecard.locked.json');
	const pins = lock.pins as Record<keyof typeof lock.pins, string>;
	const want = lockHash(lock);
	expect(lockFaults(lock, pins, want)).toEqual([]);
	const moved = { ...pins, game: 'f'.repeat(64) };
	expect(lockFaults(lock, moved, want)).toEqual(['game is not as it was locked']);
	expect(lockFaults(lock, pins, 'another')).toHaveLength(1);
});

describe('what was written down', () => {
	const { search, validation } = results;
	it('is a whole search by this plan, and every vector goes by its own name', () => {
		expect(search.lock).toBe(LOCK);
		expect(search.plan).toEqual(PLAN);
		expect(search.spentMs).toBeLessThan(PLAN.wallMs);
		expect(search.replay.same).toBe(true);
		for (const { generations } of search.searches) {
			expect(generations).toHaveLength(PLAN.generations);
			for (const g of generations) for (const c of g.ranked) expect(keyOf(c.vector)).toBe(c.key);
		}
	});
	it('claims nothing that validation did not show', () => {
		expect(validation.key).toBe(search.runoff.pick);
		// Held to the numbers themselves, so that this outlives another hand-set table.
		const { table, curious } = validation.weights;
		const both: Record<string, Record<string, number>> = {
			table: table.weights,
			curious: curious.weights
		};
		const picked = search.runoff.ranked.find((c) => c.key === validation.key)!;
		expect(SEARCHED.map((p) => p.split('.')).map(([of, name]) => both[of!]![name!])).toEqual(
			picked.vector
		);
		expect(validation.verdicts.overall.outcome).toBe('rejected');
		expect([validation.better, validation.learned]).toEqual([false, false]);
	});
});
