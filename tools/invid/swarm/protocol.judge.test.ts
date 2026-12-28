import { describe, expect, it } from 'vitest';
import { BARS, casesOf, fitCases, siteOf, townNames, type Case } from './protocol';
import { encounter, played, playedAll, type Play } from './protocol.checks';
import { estimate, fitness, judge, parity, promotes, rank, type Verdict } from './protocol.judge';
import type { Encounter } from './protocol.reduce';

const cases = fitCases(0);
const playAll = (arm: 'shipped' | 'B', play: Play, list: readonly Case[] = cases) =>
	list.map((c) => played(c, arm, play));
const shipped = playAll('shipped', { contactAt: 60_000 });
const scoreOf = (play: Play) => fitness(cases, playAll('B', play), shipped);

describe("a vector's fitness (#3499)", () => {
	it('is higher for contact sooner, and stays from 0 to 1', () => {
		const [slow, fast] = [scoreOf({ contactAt: 60_000 }), scoreOf({ contactAt: 10_000 })];
		expect(slow.why).toEqual([]);
		expect(fast.score!).toBeGreaterThan(slow.score!);
		expect(fast.score!).toBeLessThanOrEqual(1);
		expect(scoreOf({ escapes: 0, draws: 0 }).score).toBe(0);
	});

	it('falls when the player loses escapes or decoys, however soon it makes contact', () => {
		const kept = scoreOf({ contactAt: 10_000 });
		expect(scoreOf({ contactAt: 10_000, escapes: 0 }).score!).toBeLessThan(kept.score!);
		expect(scoreOf({ contactAt: 10_000, draws: 0 }).score!).toBeLessThan(kept.score!);
	});

	it('gives no score with a case missing, timed out, twice, or from another vector', () => {
		const own = playAll('B', { contactAt: 10_000 });
		const why = (list: readonly Encounter[]) => {
			const f = fitness(cases, list, shipped);
			expect(f.score).toBeNull();
			return f.why.join('; ');
		};
		expect(why(own.slice(1))).toContain('missing in B');
		expect(why([{ ...own[0]!, end: 'timeout' }, ...own.slice(1)])).toContain('no result');
		expect(why([...own, own[0]!])).toContain('two of it');
		expect(why([{ ...own[0]!, weights: 'v2' }, ...own.slice(1)])).toContain('one vector');
		expect(why([{ ...own[0]!, inputs: 'easier' }, ...own.slice(1)])).toContain('other inputs');
		const val = casesOf('validation', townNames('validation'), [{ total: 1, leaders: 0 }]);
		expect(fitness(val, [], []).why.join()).toContain('only development');
	});

	it('counts each size the same, so easy big crowds cannot carry one lone Scout', () => {
		/** Only crowds of `total` make contact. */
		const only = (total: number) =>
			cases.map((c) => played(c, 'B', c.total === total ? { contactAt: 10_000 } : {}));
		const none = scoreOf({}).score!;
		const all = scoreOf({ contactAt: 10_000 }).score! - none;
		for (const total of [1, 5, 16])
			expect(fitness(cases, only(total), shipped).score! - none).toBeCloseTo(all / 3, 5);
	});

	it('ranks the same way every time, one with no score last', () => {
		const f = scoreOf({ contactAt: 10_000 });
		const of = (vector: number[], fromReference: number, more = {}) => ({
			fitness: { ...f, ...more },
			vector,
			fromReference
		});
		const a = of([1, 2], 0);
		const b = of([1, 1], 1);
		const c = of([1, 2], 1);
		const worse = of([0, 0], 0, { score: 0 });
		const none = of([0, 0], 0, { score: null });
		for (const list of [
			[none, c, worse, b, a],
			[a, worse, none, b, c]
		])
			expect([...list].sort(rank)).toEqual([a, b, c, worse, none]);
	});
});

const TEN: Play = { contactAt: 60_000, escapes: 5, draws: 5 };
const verdict = (now: Play, towns = 10, was = TEN) =>
	judge('neighbors', 'development', playedAll('neighbors', 'development', towns, was, now));

describe('a verdict (#3499)', () => {
	it('is positive for a gain worth having that costs the player nothing', () => {
		const v = verdict({ ...TEN, contactAt: 20_000 });
		expect([v.outcome, v.why]).toEqual(['positive', []]);
		expect(v.gain.towns).toBe(10);
		expect(v.pairs).toBe(v.planned);
		expect(v.sizes.filter((s) => s.stress).every((s) => s.gain.towns === 0)).toBe(true);
	});

	it('is negative for no gain, for a gain too small to want, and for a loss', () => {
		expect(verdict(TEN).outcome).toBe('negative');
		expect(verdict({ ...TEN, contactAt: 57_000 }).outcome).toBe('negative');
		expect(verdict({ ...TEN, contactAt: 80_000 }).outcome).toBe('negative');
	});

	it('is never positive when escapes or decoys go, however good the gain', () => {
		for (const gone of [{ escapes: 0 }, { draws: 0 }])
			expect(verdict({ contactAt: 10_000, escapes: 5, draws: 5, ...gone }).outcome).toBe(
				'negative'
			);
		// Fewer of them, but too few towns to be sure: still no.
		expect(verdict({ contactAt: 10_000, escapes: 4, draws: 5 }).outcome).toBe('inconclusive');
	});

	it('is inconclusive on too few towns, or where the control never gave the chance', () => {
		const few = verdict({ ...TEN, contactAt: 20_000 }, BARS.towns - 1);
		expect(few.outcome).toBe('inconclusive');
		const shut = { contactAt: 60_000, escapes: 0, draws: 5 };
		const v = verdict({ ...shut, contactAt: 20_000 }, 10, shut);
		expect([v.outcome, v.why.join()]).toEqual([
			'inconclusive',
			expect.stringContaining('escape: the control gave the chance 0%')
		]);
	});

	it('cannot be had by leaving out a case, or a whole town', () => {
		const all = playedAll('neighbors', 'development', 10, TEN, { ...TEN, contactAt: 20_000 });
		const said = (list: readonly Encounter[]) => {
			const v = judge('neighbors', 'development', list);
			expect(v.outcome).toBe('inconclusive');
			return v.why.join();
		};
		expect(said(all.slice(0, -1))).toContain('1 planned cases missing');
		expect(said(all.filter((e) => !e.case.startsWith('development-03')))).toContain('missing');
	});

	it('takes a site out for its ground, in both arms, and not too many', () => {
		const all = playedAll('neighbors', 'development', 10, TEN, { ...TEN, contactAt: 20_000 });
		const without = (n: number) => {
			const sites = new Set(
				casesOf('development', townNames('development').slice(0, 10), [{ total: 3, leaders: 0 }])
					.filter((c) => c.kind === 'choke' || c.kind === 'routes' || c.kind === 'blocked')
					.slice(0, n)
					.map(siteOf)
			);
			const left = all.filter((e) => !sites.has(e.case.split('/').slice(0, 2).join('/')));
			return { sites, left };
		};
		const few = without(3);
		const v = judge('neighbors', 'development', few.left, few.sites);
		expect([v.outcome, v.ineligible]).toEqual(['positive', 3]);
		const many = without(30);
		expect(judge('neighbors', 'development', many.left, many.sites).outcome).toBe('inconclusive');
		expect(judge('neighbors', 'development', all, few.sites).outcome).toBe('invalid');
	});

	it('is invalid with one leak, or a pair that does not match', () => {
		const all = playedAll('neighbors', 'development', 10, TEN, { ...TEN, contactAt: 20_000 });
		const leak = { type: 'leak', t: 0, id: 0, what: 'knew where the quarry was' } as const;
		const swap = (e: Partial<Encounter>) => [{ ...all[0]!, ...e }, ...all.slice(1)];
		for (const bad of [
			{ events: [leak, ...all[0]!.events] },
			{ again: 'x' },
			{ inputs: 'x' },
			{ shared: 'x' },
			{ weights: 'x' }
		])
			expect(judge('neighbors', 'development', swap(bad)).outcome).toBe('invalid');
		expect(judge('neighbors', 'development', [...all, all[0]!]).outcome).toBe('invalid');
	});

	it('takes a town as one sample, however much was played in it', () => {
		expect(estimate([0.1]).low).toBe(-Infinity);
		const e = estimate([0, 0.1, 0.2, 0.3]);
		expect(e.mean).toBeCloseTo(0.15);
		// 3.182 × 0.1291 / 2, by hand.
		expect(e.high - e.mean).toBeCloseTo(0.2054, 3);
	});

	it('proposes a default only on all three, on the final towns', () => {
		const good = verdict({ ...TEN, contactAt: 20_000 });
		const as = (contrast: Verdict['contrast'], more = {}): Verdict => ({
			...good,
			...{ contrast, split: 'final' },
			...more
		});
		const [o, n, d] = [as('overall'), as('neighbors'), as('directed')];
		expect(promotes(o, n, d)).toBe(true);
		expect(promotes(o, as('neighbors', { outcome: 'inconclusive' }), d)).toBe(false);
		expect(promotes(as('overall', { split: 'validation' }), n, d)).toBe(false);
		// Orders are programmed: they can never stand in for neighbors.
		expect(promotes(o, as('orders'), d)).toBe(false);
	});

	it('finds an arm that differs where it cannot', () => {
		const list = casesOf('development', ['development-01'], [{ total: 1, leaders: 0 }]);
		const arms = (['A', 'B', 'C'] as const).map((arm) => encounter(list[0]!, arm));
		expect(parity(list, arms)).toEqual([]);
		const odd = { digest: 'x', again: 'x' };
		expect(parity(list, [arms[0]!, { ...arms[1]!, ...odd }, arms[2]!])).toHaveLength(2);
	});
});
