// Automated coverage for the v2 colony evaluation, readiness gate, causal crossing, and reporting (#4069).
import { describe, expect, it } from 'vitest';
import { pickColony } from '../../../../src/core/earth/colonyOption';
import { swarmPlan } from '../../../../src/core/earth/swarmOption';
import searchResults from '../../../colony-search/results.json';
import v1Final from '../final.results.json';
import v1Manifest from '../protocol.manifest.json';
import { protocolHash as v1ProtocolHash } from '../protocol';
import published from './final.results.json';
import {
	contradictionsOf,
	contrastSummary,
	factorialOf,
	falseAlarmsOf,
	guardrailsByKindOf,
	readinessOf,
	slopeOf,
	summarizeChains,
	summarizeStress,
	type RehearsalSplitSummary,
	type StressProbeRow,
	type ValidationSummary
} from './final.report';
import {
	loadLockedManifest,
	loadValidationSummary,
	primaryJobs,
	rehearsalJobs,
	stressJobs
} from './final';
import { playArm, stagingsOf, TEMPERS, TOWNS_PLAYED, type Temper } from './scorecard.checks';
import {
	lockHash,
	manifestFaults,
	PINS,
	playedBy,
	reserved,
	seedsOf,
	SHUT,
	type Manifest
} from './scorecard.manifest';
import {
	casesOf,
	CONTRASTS,
	KIND_NAMES,
	planOf,
	protocolHash,
	sha,
	STRESS,
	townNames
} from './scorecard.plan';
import type { ChainReport } from './trial.cause';
import type { Row } from './trial.report';
import { scriptHash } from './trial.scripts';

/** A synthetic locked+picked manifest for testing readiness pass/fail boundaries (never opens real towns). */
function syntheticPicked(): {
	manifest: Manifest;
	validation: ValidationSummary;
	pins: Record<(typeof PINS)[number], string>;
	rehearsed: Record<'final' | 'reserve', RehearsalSplitSummary>;
} {
	const base = reserved();
	const played = {
		validation: playedBy('validation', []),
		final: playedBy('final', []),
		reserve: playedBy('reserve', [])
	};
	const cases = SHUT.flatMap((s) => casesOf(s, played[s]));
	const pins = Object.fromEntries(PINS.map((p) => [p, sha(`pin:${p}`)])) as Record<
		(typeof PINS)[number],
		string
	>;
	const scripts = Object.fromEntries(SHUT.flatMap((s) => KIND_NAMES.map((k) => scriptHash(k, s))));
	const artifact = sha('qualified-table');
	const manifest: Manifest = {
		...base,
		towns: base.towns.map((t) => ({ ...t, layout: sha(`laid:${t.town}`).slice(0, 16) })),
		scripts,
		pins,
		earlier: townNames('development').map((t) => sha(`laid:${t}`).slice(0, 16)),
		ineligible: [],
		played,
		stagings: Object.fromEntries(cases.map((c) => [c.id, sha(`stage:${c.id}`).slice(0, 16)])),
		artifact
	};
	const validation: ValidationSummary = {
		lock: lockHash(manifest),
		key: 'cand01',
		artifact,
		outcome: 'positive',
		better: true,
		learned: true,
		why: []
	};
	const clean = (split: 'final' | 'reserve'): RehearsalSplitSummary => ({
		split,
		planned: 10,
		staged: 10,
		played: 10,
		stageFaults: [],
		broken: [],
		hard: [],
		strays: []
	});
	return {
		manifest,
		validation,
		pins,
		rehearsed: { final: clean('final'), reserve: clean('reserve') }
	};
}

describe('frozen readiness gate (#4069)', () => {
	it('keeps protected splits sealed for the current repo state (no qualified candidate from #4068)', () => {
		const manifest = loadLockedManifest();
		const validation = loadValidationSummary();
		expect(validation).not.toBeNull();
		expect(validation!.outcome).toBe('rejected');
		expect([validation!.better, validation!.learned]).toEqual([false, false]);

		const r = readinessOf({ manifest, validation });
		expect(r.ready).toBe(false);
		expect(r.protectedSealed).toBe(true);
		expect(r.qualifiedArtifact).toBeNull();
		expect(r.reasons.join('\n')).toContain('no table is picked');
		expect(r.reasons.join('\n')).toContain('overall verdict is rejected');

		// Protected towns remain strictly shut under the locked manifest.
		for (const split of SHUT) {
			expect(() => seedsOf(split, { purpose: 'play', manifest }, false)).toThrow(
				'no table is picked'
			);
		}
	});

	it('passes only when manifest is picked, validation is positive, pins hold, and rehearsal is clean', () => {
		const ok = syntheticPicked();
		expect(manifestFaults(ok.manifest, 'picked')).toEqual([]);
		expect(readinessOf(ok)).toMatchObject({
			ready: true,
			protectedSealed: false,
			qualifiedArtifact: ok.manifest.artifact,
			reasons: []
		});

		// Any single failed condition keeps protected splits sealed.
		expect(readinessOf({ ...ok, manifest: { ...ok.manifest, artifact: null } }).ready).toBe(false);
		expect(
			readinessOf({
				...ok,
				validation: { ...ok.validation, outcome: 'inconclusive', better: false }
			}).ready
		).toBe(false);
		expect(
			readinessOf({ ...ok, validation: { ...ok.validation, lock: '0000000000000000' } }).ready
		).toBe(false);
		expect(readinessOf({ ...ok, pins: { ...ok.pins, game: sha('other-game') } }).ready).toBe(false);
		expect(
			readinessOf({
				...ok,
				rehearsed: {
					...ok.rehearsed,
					final: { ...ok.rehearsed.final, hard: ['directed dev/bait/play/n1l0: leak'] }
				}
			}).ready
		).toBe(false);
	});
});

describe('job builders stay strictly on development ground (#4069)', () => {
	const dev = townNames('development').slice(0, 2);

	it('builds matched production cohorts plus replacement without touching protected towns', () => {
		const { cases, replacementCases, jobs } = primaryJobs(dev);
		expect(cases.every((c) => c.split === 'development' && !c.stress)).toBe(true);
		expect(
			replacementCases.every((c) => c.split === 'development' && c.total === 5 && c.leaders === 1)
		).toBe(true);
		expect(jobs.every((j) => dev.includes(j.town))).toBe(true);
	});

	it('rehearses validation, final, and reserve scripts on development towns alone', () => {
		const jobs = rehearsalJobs(dev);
		const splits = new Set(jobs.map((j) => (j.kind === 'rehearse' ? j.case.split : '')));
		expect(splits).toEqual(new Set(['validation', 'final', 'reserve']));
		expect(jobs.every((j) => dev.includes(j.town))).toBe(true);
	});

	it('separates over-cap stress probes (20 and 50 Scouts) on development towns', () => {
		const jobs = stressJobs(dev);
		const sizes = new Set(jobs.map((j) => (j.kind === 'stress' ? j.scouts : 0)));
		expect([...sizes].sort((a, b) => a - b)).toEqual([...STRESS]);
		expect(jobs.every((j) => dev.includes(j.town))).toBe(true);
	});
});

describe('reporting math: intervals, effect sizes, size trend, false alarms, factorial and contradictions', () => {
	const towns = TOWNS_PLAYED;
	const cases = casesOf('development', towns);
	const stagings = stagingsOf(cases);
	const makeRows = (arm: Parameters<typeof playArm>[0], temper: Temper): Row[] =>
		playArm(arm, temper).map((encounter) => ({
			case: encounter.case,
			arm,
			encounter,
			provenance: {
				ways: {},
				player: planOf(encounter.case.split('/')[1] as (typeof KIND_NAMES)[number]).axis === null,
				strays: [],
				dropped: 0,
				told: arm === 'orderMuted' || arm === 'bothMuted' ? 0 : 1,
				via: [],
				choices: arm === 'directed' ? 0 : 2,
				bySight: arm === 'socialMuted' || arm === 'bothMuted' ? 0 : 1,
				acts: { open: 0, held: 0, weighed: 0, settled: [], offered: {}, chose: {}, ran: {} }
			},
			time: {
				up: 1000,
				resting: 100,
				jammed: 0,
				aimless: 0,
				tending: 100,
				moving: 700,
				noticing: 100
			},
			suspects: [],
			causes: {}
		}));

	const rows: Row[] = [
		...makeRows('directed', TEMPERS.dull),
		...makeRows('reference', TEMPERS.sound),
		...makeRows('candidate', TEMPERS.sound),
		...makeRows('socialMuted', { ...TEMPERS.sound, follows: false }),
		...makeRows('orderMuted', TEMPERS.sound),
		...makeRows('bothMuted', { ...TEMPERS.sound, follows: false })
	];
	const encounters = rows.map((r) => r.encounter);

	it('computes contrast intervals, effect sizes, and size-trend slopes cleanly', () => {
		const { summary } = contrastSummary('overall', 'development', towns, stagings, encounters);
		expect(summary.outcome).toBe('positive');
		expect(summary.composite!.mean).toBeGreaterThan(0.3);
		expect(summary.composite!.towns).toBe(towns.length);
		expect(summary.sizes.map((s) => s.total)).toEqual([1, 3, 5, 10, 16]);
		expect(
			slopeOf([
				{ total: 1, mean: 0.1 },
				{ total: 2, mean: 0.2 },
				{ total: 4, mean: 0.3 }
			])
		).toBeCloseTo(0.1, 4);
		expect(slopeOf([{ total: 5, mean: 0.2 }])).toBeNull();
	});

	it('builds the 2x2 social x orders factorial, false alarms, and per-kind guardrails', () => {
		const arms = [
			'directed',
			'reference',
			'candidate',
			'socialMuted',
			'orderMuted',
			'bothMuted'
		] as const;
		const fact = factorialOf(cases, stagings, rows, arms);
		expect(fact.map((r) => [r.arm, r.social, r.orders])).toEqual([
			['directed', true, true],
			['reference', true, true],
			['candidate', true, true],
			['socialMuted', false, true],
			['orderMuted', true, false],
			['bothMuted', false, false]
		]);

		const alarms = falseAlarmsOf(cases, stagings, rows, arms);
		expect(alarms.every((a) => a.quietControlRuns > 0 && a.quietUnfoundedSpells === 0)).toBe(true);

		const byKind = guardrailsByKindOf(cases, stagings, rows, 'directed', 'candidate');
		expect(byKind.map((k) => k.kind)).toEqual(['encounter', 'getaway', 'bait', 'passing']);
		expect(byKind.every((k) => planOf(k.kind).axis === null)).toBe(true);
	});

	it('surfaces contradictions, chain summaries, and separate stress summaries', () => {
		const leakedChain: ChainReport = {
			case: 'development-01/relay/linked/n3l0',
			before: 'abc',
			leaked: true,
			whole: false,
			links: [
				{
					from: 1,
					to: 2,
					outcome: 'by sight',
					eligible: true,
					afterMs: 400,
					soon: true,
					noticed: true
				},
				{
					from: 2,
					to: 3,
					outcome: 'another way',
					eligible: false,
					afterMs: 800,
					soon: false,
					noticed: false
				}
			]
		};
		expect(summarizeChains(3, [leakedChain])).toMatchObject({
			size: 3,
			towns: 1,
			eligibleLinks: 1,
			bySight: 1,
			wholeChains: 0,
			leakedChains: 1,
			medianAfterMs: 400
		});
		const contras = contradictionsOf(cases, stagings, rows, [leakedChain]);
		expect(contras.some((c) => c.category === 'chain-leak-or-fail')).toBe(true);

		const stressRows: StressProbeRow[] = [
			{
				kind: 'colony',
				id: 'stress/colony/development-01/seen/n20/reference',
				town: 'development-01',
				scenario: 'seen',
				scouts: 20,
				soldiers: 0,
				arm: 'reference',
				eligible: true,
				why: null,
				ms: 500,
				digest: 'abc',
				leaks: [],
				told: 10,
				chose: 2,
				social: 1,
				ordersReceived: 0,
				replay: 'cmd'
			}
		];
		expect(summarizeStress(stressRows)[0]).toMatchObject({
			scouts: 20,
			kind: 'colony',
			arm: 'reference',
			planned: 1,
			eligible: 1,
			leaks: 0,
			chose: 2,
			social: 1
		});
	});
});

describe('invariants: Earth Directed C default and v1 results untouched (#4069)', () => {
	it('keeps Earth Directed C unchanged by default and colony opt-in only', () => {
		expect(pickColony('')).toBeNull();
		expect(pickColony('?biome=earth&intro=0')).toBeNull();
		expect(pickColony('?biome=earth&colony=reference')).toBe('reference');
		expect(swarmPlan('')?.mind).toBe('B');
		expect(swarmPlan('')?.orders).toBeUndefined();
	});

	it('keeps v1 protocol, manifest, and final results intact alongside v2 protocol and #4068 validation record', () => {
		expect(v1Manifest.version).toBe(1);
		expect(v1ProtocolHash()).toBe(v1Final.protocol);
		expect(v1Final.verdicts.neighbors.outcome).toBe('inconclusive');
		expect(protocolHash()).toBe('e05a0a50c954bb39');
		expect(searchResults.validation.verdicts.overall.outcome).toBe('rejected');
		expect(Object.keys(CONTRASTS)).toEqual([
			'overall',
			'handset',
			'learning',
			'social',
			'orders',
			'interplay',
			'replacement'
		]);
	});

	it('publishes a complete, honest development-only diagnosis with protected splits sealed (#4069)', () => {
		expect(published.schema).toBe('invid-colony-v2-evaluation');
		expect(published.split).toBe('development');
		expect(published.readiness.ready).toBe(false);
		expect(published.readiness.protectedSealed).toBe(true);
		expect(published.readiness.qualifiedArtifact).toBeNull();
		expect(published.eligibility.plannedPerArm).toBe(456);
		expect(published.eligibility.eligiblePerArm).toBe(456);
		expect(published.eligibility.missing).toBe(0);
		expect(published.eligibility.broken).toBe(0);
		expect(published.eligibility.auditMismatches).toBe(0);
		expect(published.eligibility.parityFaults).toEqual([]);
		expect(published.eligibility.referenceMatchesCandidate).toBe(true);
		expect(published.claims).toEqual({
			better: false,
			learned: false,
			social: true,
			proposes: false
		});
		expect(published.contrasts.learning.outcome).toBe('negative');
		expect(published.contrasts.social.outcome).toBe('positive');
		expect(published.contrasts.interplay.outcome).toBe('positive');
		expect(published.contrasts.replacement.outcome).toBe('described');
		expect(published.factorial).toHaveLength(6);
		expect(published.falseAlarms).toHaveLength(6);
		expect(published.guardrailsByKind).toHaveLength(4);
		expect(published.chains.map((c) => c.size)).toEqual([3, 5]);
		expect(published.stress.rows).toHaveLength(60);
		expect(published.stress.rows.every((r) => r.eligible && r.leaks.length === 0)).toBe(true);
		expect(published.scriptRehearsal.map((s) => s.split)).toEqual([
			'validation',
			'final',
			'reserve'
		]);
		expect(
			published.scriptRehearsal.every((s) => s.broken.length === 0 && s.hard.length === 0)
		).toBe(true);
		expect(published.contradictions.length).toBeGreaterThan(0);
		expect(published.replays.length).toBeGreaterThan(0);
		expect(Object.keys(published.pillars).sort()).toEqual([
			'causalPropagation',
			'learning',
			'performance',
			'playability'
		]);
	});
});
