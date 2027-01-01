// Playable Directed swarm vs. measured runner verification on development seeds (#3514).
// Confirms artifact identity (frozen hand-made reference), scored/executed decisions,
// order delivery, commander-loss recovery, disabled-path isolation, production cap,
// and stable restarts without opening any held-out split.
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { citySim } from '../../../src/core/city/simCity';
import { TIERS } from '../../../src/core/combat/damage';
import { BUNCH_MOST } from '../../../src/core/earth/bunchPose';
import { REFERENCE } from '../../../src/core/earth/instincts';
import { herless } from '../../../src/core/earth/regis';
import { scoutUp } from '../../../src/core/earth/scout';
import {
	createSwarmProfile,
	withSwarm,
	type Asked,
	type OrderEvent,
	type SwarmPlan
} from '../../../src/core/earth/swarm';
import { pickSwarm, SWARM_TABLE } from '../../../src/core/earth/swarmOption';
import { invidCount } from '../../../src/core/earth/waveCounts';
import { stepGuardian } from '../../../src/core/guardian/guardian';
import { gunAim } from '../../../src/core/guardian/view';
import { buildCityRules } from '../../../src/core/net/cityRules';
import { cityRulesData } from '../../../src/core/net/rules';
import { startRun } from '../../../src/core/net/start';
import * as onFoot from '../../../src/core/onfoot';
import { applyHit, stepRun, type Run, type RunRules } from '../../../src/core/run';
import type { SwarmCase } from './cases';
import { flips } from './earth';
import { choicesOf, frozen } from './frozen';
import { casesOf, seedsOf, type Arm } from './protocol';
import { beginRun, handsAt, runCase } from './runner';
import { groundOf, siteFor, stage } from './scenarios';

const CODE = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };
const sha = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');

const devSeed = seedsOf('development', { purpose: 'course' }).get('development-01')!;
let devGround: ReturnType<typeof groundOf> | undefined;
const getDevGround = () => (devGround ??= groundOf(devSeed));

function devCase(kind: string, total: number, leaders: 0 | 1) {
	const c = casesOf('development', ['development-01'], [{ total, leaders }]).find(
		(x) => x.kind === kind
	)!;
	const { site } = siteFor(c, 'main', getDevGround());
	expect(site, `${c.id} site`).not.toBeNull();
	return { c, site: site! };
}

/** Playable game rules from a page query string (`buildCityRules` + `SWARM_TABLE`), but for the Regis (#4340). */
function playableRules(search: string, seed: number, rng: number): RunRules {
	const data = cityRulesData(search, {
		seed,
		lowPower: false,
		arrival: false,
		supplySeed: rng
	});
	const sim = citySim(data.search, seed, { lowPower: false, graze: data.graze });
	return herless(buildCityRules(data, CODE, { sim }));
}

/** Attach read-only telemetry to already-built playable rules without altering decisions. */
function observedRules(rules: RunRules, profile: ReturnType<typeof createSwarmProfile>): RunRules {
	const existing = rules.scouts?.swarm;
	const plan: SwarmPlan = existing
		? {
				mind: existing.mind,
				table: SWARM_TABLE,
				...(existing.muted ? { orders: 'muted' as const } : {}),
				tells: true,
				orderLog: true,
				profile
			}
		: { mind: 'shipped', tells: true, orderLog: true, profile };
	const { rules: next, why } = withSwarm(rules, plan);
	expect(why).toBeNull();
	return next;
}

/** Step a staged `SwarmCase` through playable rules, optionally killing scheduled IDs. */
function playViaGame(
	staged: SwarmCase,
	search: string,
	ticks: number,
	observe = false
): {
	readonly run: Run;
	readonly final: string;
	readonly asked: readonly Asked[];
	readonly orders: readonly { readonly tick: number; readonly events: readonly OrderEvent[] }[];
	readonly profile: ReturnType<typeof createSwarmProfile>;
} {
	const base = playableRules(search, staged.town, staged.rng);
	const asked: Asked[] = [];
	const profile = { ...createSwarmProfile(), asked };
	const rules = observe ? observedRules(base, profile) : base;
	let run = beginRun(staged, rules);
	const orders: { tick: number; events: readonly OrderEvent[] }[] = [];
	const killsByTick = new Map<number, number[]>();
	for (const k of staged.kills ?? []) {
		const list = killsByTick.get(k.tick);
		if (list) list.push(k.id);
		else killsByTick.set(k.tick, [k.id]);
	}
	for (let t = 0; t < ticks; t++) {
		for (const id of killsByTick.get(t) ?? []) {
			const who = run.scouts!.find((s) => s.id === id);
			if (who && scoutUp(who))
				run = applyHit(
					run,
					{ victim: { kind: 'scout', id }, damage: Math.max(TIERS.grunt, who.health.max * 4) },
					rules
				).run;
		}
		const step = stepRun(run, handsAt(staged.script, t), rules);
		run = step.run;
		if (step.orders?.length) orders.push({ tick: t + 1, events: step.orders });
	}
	return { run, final: sha(run), asked, orders, profile };
}

describe('artifact integrity, default Directed, and production cap (#3514)', () => {
	it('ships the frozen hand-made reference table unchanged and settles every frozen choice alike', () => {
		const fr = frozen('first');
		expect(fr.learned).toBe(false);
		expect(fr.artifact).toBe('29544dc3600b117efd4bebc361352d4f07d9e9eeb1a94bf6587f402606dcac50');
		expect(SWARM_TABLE).toEqual(fr.table);
		expect(SWARM_TABLE).toEqual(REFERENCE);
		expect(flips(choicesOf('first'), SWARM_TABLE.weights, true)).toBe(0);
	});

	it('keeps the production wave cap at 16 and defaults Earth to Directed', () => {
		expect(BUNCH_MOST).toBe(16);
		const counts = Array.from({ length: 30 }, (_, i) => invidCount(i));
		expect(Math.max(...counts)).toBe(16);
		expect(pickSwarm('?biome=earth&cityseed=5')).toBe('C');
		expect(pickSwarm('?biome=earth&cityseed=5&swarm=current')).toBeNull();
	});
});

describe('playable game vs. measured runner on development-01 (#3514)', () => {
	const TICKS = 480;
	const fr = frozen('first');

	it('matches scored and executed decisions across Directed (default), B, A, and current', () => {
		const { c, site } = devCase('routes', 5, 0);
		const pairs: readonly [string, Arm][] = [
			['', 'C'],
			['&swarm=c', 'C'],
			['&swarm=b', 'B'],
			['&swarm=a', 'A'],
			['&swarm=current', 'shipped']
		];
		for (const [word, arm] of pairs) {
			const staged: SwarmCase = {
				...stage(c, 'main', site, devSeed, arm, fr.table),
				horizon: TICKS
			};
			const search = `?biome=earth&cityseed=${devSeed}&death=off${word}`;

			// Uninstrumented playable game matches measured runner step-for-step.
			const gamePlain = playViaGame(staged, search, TICKS, false);
			const runnerAsked: Asked[] = [];
			const runnerProfile = { ...createSwarmProfile(), asked: runnerAsked };
			const runnerSummary = runCase(staged, undefined, true, true, runnerProfile);
			expect(gamePlain.final, `final ${word || 'default'} vs ${arm}`).toBe(runnerSummary.final);

			// Instrumented playable game makes the exact same scored & executed decisions.
			const gameObs = playViaGame(staged, search, TICKS, true);
			expect(gameObs.final, `obs invariance ${word || 'default'}`).toBe(gamePlain.final);
			expect(gameObs.asked, `asked ${word || 'default'} vs ${arm}`).toEqual(runnerAsked);
			expect(gameObs.profile.neighbors, `neighbors ${word || 'default'}`).toEqual(
				runnerProfile.neighbors
			);

			if (arm === 'shipped') {
				expect(gameObs.asked).toHaveLength(0);
				expect(gameObs.profile.neighbors.views).toBe(0);
			} else if (arm === 'A') {
				expect(gameObs.profile.neighbors.views).toBe(0);
			} else {
				expect(gameObs.asked.length).toBeGreaterThan(0);
				expect(gameObs.profile.neighbors.views).toBeGreaterThan(0);
			}
		}
	});

	it('matches order delivery and commander-loss recovery identically between playable Directed and runner C', () => {
		const { c, site } = devCase('routes', 5, 1);
		const lossTick = 210;
		const kills = [{ id: 5, tick: lossTick }] as const;

		// 1. Live orders: playable default Directed vs runner C, and muted ?swarm=b vs runner B.
		for (const [word, arm, expectDelivered] of [
			['', 'C', true],
			['&swarm=b', 'B', false]
		] as const) {
			const staged: SwarmCase = {
				...stage(c, 'main', site, devSeed, arm, fr.table),
				horizon: TICKS
			};
			const search = `?biome=earth&cityseed=${devSeed}&death=off&bigger=waves${word}`;
			const runnerOrders: { tick: number; events: readonly OrderEvent[] }[] = [];
			const runnerSummary = runCase(
				staged,
				(t, { step }) => {
					if (step.orders?.length) runnerOrders.push({ tick: t.tick, events: step.orders });
				},
				true,
				true
			);
			const game = playViaGame(staged, search, TICKS, true);
			expect(game.final, `orders final ${arm}`).toBe(runnerSummary.final);
			expect(game.orders, `orders log ${arm}`).toEqual(runnerOrders);
			const delivered = game.orders.flatMap((o) => o.events).filter((e) => !e.muted);
			const received = delivered.flatMap((e) => e.received);
			if (expectDelivered) expect(received.length).toBeGreaterThan(0);
			else expect(received).toHaveLength(0);
		}

		// 2. Commander-loss recovery: Soldier killed at tick 210 emits cut and clears stale authority.
		const stagedLoss: SwarmCase = {
			...stage(c, 'main', site, devSeed, 'C', fr.table, kills),
			horizon: TICKS
		};
		const search = `?biome=earth&cityseed=${devSeed}&death=off&bigger=waves`;
		const runnerOrders: { tick: number; events: readonly OrderEvent[] }[] = [];
		const runnerSummary = runCase(
			stagedLoss,
			(t, { step }) => {
				if (step.orders?.length) runnerOrders.push({ tick: t.tick, events: step.orders });
			},
			true,
			true
		);
		const gameLoss = playViaGame(stagedLoss, search, TICKS, true);
		expect(gameLoss.final).toBe(runnerSummary.final);
		expect(gameLoss.orders).toEqual(runnerOrders);
		const cuts = gameLoss.orders
			.flatMap((o) => o.events)
			.filter((e) => e.kind === 'cut' && !e.muted);
		expect(cuts.length).toBeGreaterThan(0);
		// Soldier is down and no surviving Scout holds stale non-lost orders from the dead leader.
		const soldier = gameLoss.run.scouts!.find((s) => s.id === 5);
		expect(soldier && scoutUp(soldier)).toBe(false);
		expect(
			gameLoss.run.scouts!.some((s) => scoutUp(s) && s.told?.by === 5 && s.told.phase !== 'lost')
		).toBe(false);
	});

	it('restarts cleanly with identical outcomes across fresh runs on the same development seed', () => {
		const search = `?biome=earth&at=chase&intro=0&cityseed=${devSeed}&bigger=waves&wave=5&death=off`;
		const runOnce = () => {
			const rules = playableRules(search, devSeed, 1);
			let run = startRun(rules, { from: 'deck', speed: 0, stages: [] });
			for (let t = 0; t < 180; t++) run = stepRun(run, handsAt([], t), rules).run;
			return sha(run);
		};
		const first = runOnce();
		const second = runOnce();
		expect(second).toBe(first);
	});
});
