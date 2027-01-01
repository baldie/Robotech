// The pilot's gates (#4067): each stops the lock for its own reason, on made-up runs. No game is played but one short job.
import { describe, expect, it } from 'vitest';
import { readCurious } from '../../../../src/core/earth/colony/curiosity';
import { readInstincts } from '../../../../src/core/earth/instincts';
import { GENERATION, lockOf, SEARCHED, STAGES } from './pilot';
import {
	capacityGate,
	capacityOf,
	chainsOf,
	groundGate,
	guardGate,
	headroomGate,
	inertIn,
	learningGate,
	pairsGate,
	restoreGate,
	sensitivityGate,
	spreadOf,
	type Effect
} from './pilot.report';
import { END_NAMES, endOf, EXTREMES, PARAMS, VECTORS } from './pilot.vectors';
import {
	BROKEN,
	playArm,
	stagingsOf,
	TEMPERS,
	TOWNS_PLAYED,
	type TemperName
} from './scorecard.checks';
import { cardOf } from './scorecard.judge';
import { LEAST } from './budget';
import { manifestFaults, seedsOf } from './scorecard.manifest';
import { casesOf, fitCases, sha, SPLITS, townNames, TOWNS } from './scorecard.plan';
import type { ChainReport, Link } from './trial.cause';

const cases = casesOf('development', TOWNS_PLAYED);
const stagings = stagingsOf(cases);
const card = (name: TemperName) =>
	cardOf('candidate', cases, stagings, playArm('candidate', TEMPERS[name]));
const broken = Object.fromEntries(BROKEN.map((b) => [b, card(b)]));

describe('the vectors', () => {
	it('are all legal, and no two are one', () => {
		for (const [name, { table, curious }] of VECTORS) {
			expect(readInstincts(table).ok, name).toBe(true);
			expect(readCurious(curious).ok, name).toBe(true);
		}
		const said = [...VECTORS.values()].map(({ table, curious }) =>
			JSON.stringify([table.weights, curious!.weights])
		);
		// A weight already at an end by hand is the hand-set vector again.
		const [hand, ...rest] = said;
		const others = rest.filter((s) => s !== hand);
		expect(new Set(others).size).toBe(others.length);
	});
	it('are as many in the generation that is timed as a search has', () => {
		expect(new Set(GENERATION).size).toBe(LEAST.vectors);
	});
	it('are played on development towns alone', () => {
		const shut = SPLITS.filter((s) => s !== 'development').flatMap(townNames);
		for (const stage of Object.values(STAGES))
			for (const job of stage()) {
				expect(townNames('development')).toContain(job.case.town);
				expect(shut).not.toContain(job.case.town);
			}
	});
});

describe('sensitivity', () => {
	const effect = (vector: string, kinds: Effect['acted']): Effect => ({
		...{ vector, open: 1, chose: {}, ran: {}, held: 0, bySight: 0, composite: 0.5, axes: {} },
		...{ acted: kinds, moved: kinds, scored: kinds }
	});
	const all = (dead: string) =>
		new Map(
			[...PARAMS.flatMap((p) => END_NAMES.map((e) => endOf(p, e))), ...Object.keys(EXTREMES)].map(
				(v) => [v, effect(v, v.startsWith(dead) ? [] : ['notice', 'reach'])]
			)
		);
	const names = Object.keys(EXTREMES);
	it('wants two vectors that act and score otherwise in two families', () => {
		expect(sensitivityGate(all('nobody'), names, PARAMS).ok).toBe(true);
		const weak = new Map(all('nobody'));
		for (const n of names.slice(1)) weak.set(n, effect(n, ['notice']));
		expect(sensitivityGate(weak, names, PARAMS).why[0]).toMatch(/^1 extreme/);
	});
	it('stops for a weight that moves nobody, if it is to be searched', () => {
		const effects = all('curious.company');
		expect(inertIn(effects)).toEqual(['curious.company']);
		expect(sensitivityGate(effects, names, PARAMS).ok).toBe(false);
		const rest = PARAMS.filter((p) => p !== 'curious.company');
		expect(sensitivityGate(effects, names, rest).ok).toBe(true);
		expect(SEARCHED.length).toBeGreaterThan(0);
	});
	it('stops where an end was not played', () => {
		const some = all('nobody');
		some.delete('table.crowd:most');
		expect(sensitivityGate(some, names, PARAMS).why.join()).toContain('table.crowd:most');
	});
});

describe('headroom', () => {
	it('is there between a dull colony and a sound one, and goes by the best that was played', () => {
		const played = new Map([
			['dull', card('dull')],
			['sound', card('sound')]
		]);
		const got = headroomGate(card('dull'), played, broken);
		expect(got).toMatchObject({ ok: true, best: 'sound' });
	});
	it('is not where the best is no better than a broken colony on one axis', () => {
		const got = headroomGate(card('freeze'), new Map([['dull', card('dull')]]), broken);
		expect(got.ok).toBe(false);
		expect(got.why.some((w) => w.startsWith('collective'))).toBe(true);
	});
});

it('there is nothing to learn where nothing played is better than the hand', () => {
	const [dull, sound] = [card('dull'), card('sound')];
	const of = (hand: typeof dull, other: typeof dull) =>
		learningGate(
			'reference',
			new Map([
				['reference', hand],
				['bold', other]
			])
		);
	expect(of(dull, sound).ok).toBe(true);
	expect(of(sound, dull).why[0]).toMatch(/^bold is -0/);
	expect(of(sound, sound).ok).toBe(false);
	expect(learningGate('reference', new Map([['reference', sound]])).ok).toBe(false);
});

it('pairs that began apart, or a run short, are no pairs', () => {
	const whole = card('sound');
	const of = (...cards: (typeof whole)[]) =>
		pairsGate({ stage: new Map(cards.map((c, k) => [`v${k}`, c])) });
	expect(of(whole).ok).toBe(true);
	const off = { ...whole, cells: whole.cells.map((c) => ({ ...c, before: 'elsewhere' })) };
	expect(of(whole, off).ok).toBe(false);
	expect(of({ ...whole, missing: ['one'] }).why).toEqual(['stage v0: 1 missing, one']);
	// None of one vector's made twice, and enough of them all; or not.
	expect(of(whole, { ...whole, audited: 0 }).ok).toBe(true);
	expect(of({ ...whole, audited: 0.01 }).why).toEqual(['stage: too few runs made twice']);
	expect(of().ok).toBe(false);
});

it('a run gone on with has to be the run', () => {
	expect(restoreGate({ kept: ['a', 'b'], resumed: ['a', 'b'] }).ok).toBe(true);
	expect(restoreGate({ kept: ['a', 'b'], resumed: ['a', 'c'] }).why).toEqual([
		'resumed is not kept, from run 1'
	]);
	expect(restoreGate({ kept: ['a', 'b'], resumed: ['a'] }).ok).toBe(false);
	expect(restoreGate({}).ok).toBe(false);
});

it('guardrails need towns enough for how far apart the towns are', () => {
	const calm = spreadOf(card('sound'), card('sound'));
	expect(guardGate(calm, 1).ok).toBe(true);
	const wide = {
		damaged: { sd: 0.1, band: 0.05, half: { validation: 0.084, final: 0.064 }, towns: 18 }
	};
	expect(guardGate(wide, 1).why).toHaveLength(2);
	// ...and are none where no weight had a say.
	expect(guardGate(calm, 0).ok).toBe(false);
	// Half the towns differ by 0.2: the standard deviation, and the range of 8 (t 2.365) by hand.
	const base = card('sound');
	const some = {
		...base,
		cells: base.cells.map((c) => {
			const up = TOWNS_PLAYED.indexOf(c.town) % 2 === 0;
			return c.guard && up ? { ...c, guard: { ...c.guard, damaged: c.guard.damaged + 0.2 } } : c;
		})
	};
	const { sd, half } = spreadOf(base, some).damaged;
	expect(sd).toBeCloseTo(0.107, 3);
	expect(half.validation).toBeCloseTo((2.365 * 0.1069) / Math.sqrt(8), 3);
});

it('a search has to fit its time, and so does what comes after it', () => {
	const pace = { 1: 4000, 3: 3500, 5: 3000, 10: 2000, 16: 1500 };
	const per = fitCases([TOWNS_PLAYED[0]!]).length;
	const quick = capacityOf({ runs: 342, seconds: 360 }, per, pace);
	// 9 vectors, 2 towns, 10 generations: ten times the one that was timed.
	expect(quick.search.hours).toBeCloseTo(1, 6);
	expect(capacityGate(quick).ok).toBe(true);
	const slow = capacityOf({ runs: 342, seconds: 900 }, per, pace);
	expect(capacityGate(slow).why[0]).toContain('too long');
});

it('the ground kept back has to be enough, and nowhere seen before', () => {
	const towns = SPLITS.filter((s) => s !== 'development').flatMap((s) =>
		townNames(s).map((town) => ({ town, layout: `laid ${town}` }))
	);
	expect(groundGate({ towns, earlier: ['laid x'], ineligible: [] }).ok).toBe(true);
	expect(groundGate({ towns, earlier: ['laid v2-final-01'], ineligible: [] }).why).toEqual([
		'v2-final-01 is one already looked at'
	]);
	const none = townNames('final')
		.slice(0, TOWNS.count.final - TOWNS.played.final + 1)
		.map((t) => ({ site: `${t}/relay`, why: 'no ground' }));
	expect(groundGate({ towns, earlier: [], ineligible: none }).why).toEqual([
		'final: ground in 11 towns, not 12'
	]);
});

it('a chain counts for those moved by sight in time, and not past a hidden link that leaked', () => {
	const link = (more: Partial<Link>): Link => ({
		...{ from: 1, to: 2, outcome: 'by sight', eligible: true, afterMs: 900, soon: true },
		...{ noticed: false, ...more }
	});
	const chain = (leaked: boolean): ChainReport => ({
		...{ case: 'c', before: 'b', leaked, whole: !leaked },
		links: [link({}), link({ from: 2, to: 3 })]
	});
	expect(chainsOf([chain(false), chain(true)])).toEqual({
		...{ chains: 2, receivers: 4, bySight: 3, whole: 1, leaked: 1, noticed: 0, share: 0.75 }
	});
	expect(chainsOf([])).toMatchObject({ chains: 0, share: 0 });
});

it('the lock is one the manifest takes, and no town opens for it before a table is picked', () => {
	const ground = {
		towns: SPLITS.filter((s) => s !== 'development').flatMap((s) =>
			townNames(s).map((town) => ({ town, layout: sha(`laid ${town}`).slice(0, 16) }))
		),
		earlier: townNames('development').map((t) => sha(`laid ${t}`).slice(0, 16)),
		ineligible: [{ site: 'v2-reserve-01/relay', why: 'no ground' }]
	};
	const by = { code: 'a', evaluator: 'b', directed: 'c', reference: 'd', node: 'e' };
	const locked = lockOf(ground, by, (c) => sha(c.id));
	expect(manifestFaults(locked, 'locked')).toEqual([]);
	expect(locked.played!.reserve).not.toContain('v2-reserve-01');
	expect(() => seedsOf('validation', { purpose: 'play', manifest: locked }, false)).toThrow(
		'no table is picked'
	);
});
