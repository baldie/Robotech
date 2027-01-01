// Playable v2 colony comparison & research handoff verification (#4070).
// Checks artifact eligibility, hand-set labeling, revision/geometry drift, options,
// precedence, fallback, differential replay (playable game, local server, runner),
// deployment caps/isolation, and all blind spectator + short play comparison links.
// Never opens any held-out validation, final, or reserve town.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { citySim, type CitySim } from '../../../../src/core/city/simCity';
import { BUNCH_MOST } from '../../../../src/core/earth/bunchPose';
import { ATTENTION } from '../../../../src/core/earth/colony/attention';
import { CURIOUS_REFERENCE } from '../../../../src/core/earth/colony/curiosity';
import { LIMITS } from '../../../../src/core/earth/colony/evidence';
import { colonised, pickColony } from '../../../../src/core/earth/colonyOption';
import {
	COLONY_SCENES,
	pickShotColony,
	type ColonyScene
} from '../../../../src/core/earth/colonyPose';
import { REFERENCE } from '../../../../src/core/earth/instincts';
import { openGroundOf } from '../../../../src/core/earth/openGround';
import { herless } from '../../../../src/core/earth/regis';
import { scoutUp } from '../../../../src/core/earth/scout';
import { pickSwarm, SWARM_TABLE } from '../../../../src/core/earth/swarmOption';
import { invidCount } from '../../../../src/core/earth/waveCounts';
import {
	EXPERIMENTS,
	EXPERIMENTS_KEY,
	experimentSearch,
	loadExperiments
} from '../../../../src/core/experiments';
import { stepGuardian } from '../../../../src/core/guardian/guardian';
import { gunAim } from '../../../../src/core/guardian/view';
import { buildCityRules } from '../../../../src/core/net/cityRules';
import { worldCitySearch } from '../../../../src/core/net/mp/hostedWorld';
import { cityRulesData } from '../../../../src/core/net/rules';
import { createLocalServer } from '../../../../src/core/net/server';
import { isRunStart, startRun, type RunStart } from '../../../../src/core/net/start';
import { createLoopback, createNetClient } from '../../../../src/core/net/transport';
import { viewOf } from '../../../../src/core/net/view';
import * as onFoot from '../../../../src/core/onfoot';
import { SHOULDER } from '../../../../src/core/onfoot/camera';
import { hands } from '../../../../src/core/players/hands.checks';
import { createWorld, SOLO } from '../../../../src/core/players/world';
import { stepRun, type Run, type RunInput, type RunRules } from '../../../../src/core/run';
import { BLIND_SPECTATOR, playsOf, SIDES } from '../../../../src/render/invidPoses/blind';
import { links, playLinkOf, playLinks } from '../colony.play';
import { recorder } from '../colony.trace';
import { seedsOf as v1SeedsOf } from '../protocol';
import { beginRun, handsAt, make, runCase } from '../runner';
import { currentPins, loadLockedManifest, loadValidationSummary } from './final';
import { readinessOf } from './final.report';
import { lockHash, seedsOf as v2SeedsOf, SHUT } from './scorecard.manifest';
import { KIND_NAMES, protocolHash, VERSION } from './scorecard.plan';
import { movedIn, printOf } from './towns';
import { HANDSET } from './trial.play';
import { scriptHash } from './trial.scripts';

const CODE = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };
const sha = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');

let town5Sim: CitySim;
beforeAll(() => {
	const data = cityRulesData('?biome=earth&cityseed=5&death=off', {
		seed: 5,
		lowPower: false,
		arrival: false
	});
	town5Sim = citySim(data.search, 5, { lowPower: false, graze: data.graze });
});

function playableRules(search: string, seed = 5, rng = 1): RunRules {
	const data = cityRulesData(search, { seed, lowPower: false, arrival: false, supplySeed: rng });
	const sim =
		seed === 5 ? town5Sim : citySim(data.search, seed, { lowPower: false, graze: data.graze });
	return herless(buildCityRules(data, CODE, { sim }));
}

describe('artifact eligibility, hand-set labeling, and drift (#4070)', () => {
	it('confirms no learned artifact qualified and keeps opt-in labeled as hand-set reference', () => {
		const manifest = loadLockedManifest();
		const validation = loadValidationSummary();
		const pins = currentPins();
		const ready = readinessOf({ manifest, validation, pins });

		expect(ready.ready).toBe(false);
		expect(ready.protectedSealed).toBe(true);
		expect(ready.qualifiedArtifact).toBeNull();
		expect(manifest.artifact).toBeNull();
		expect(lockHash(manifest)).toBe('cb5e6d91a08f3a04');
		expect(VERSION).toBe(4);
		expect(protocolHash()).toBe('e05a0a50c954bb39');

		// Hand-set tables match the locked pins and carry no learned weights.
		expect(CURIOUS_REFERENCE.id).toBe('v2-reference');
		expect(CURIOUS_REFERENCE).toEqual(HANDSET.curious);
		expect(SWARM_TABLE).toEqual(REFERENCE);
		expect(SWARM_TABLE).toEqual(HANDSET.table);
		expect(sha(SWARM_TABLE)).toBe(manifest.pins.directed);
		expect(sha([HANDSET.table, HANDSET.curious])).toBe(manifest.pins.reference);
		expect(sha(CURIOUS_REFERENCE)).toBe(
			'9157718f587c56e62300191c6f92cc471f03fea0d505217275763082a43e383b'
		);

		// Experimental option defaults to Directed C and explicitly labels reference as hand-set.
		const entry = EXPERIMENTS.find((e) => e.param === 'colony');
		expect(entry).toBeDefined();
		expect(entry!.options[0]).toMatchObject({ value: null });
		expect(entry!.options[1]).toMatchObject({ value: 'reference' });
		expect(entry!.options[1]!.label.toLowerCase()).toContain('hand-set');
		expect(entry!.about.toLowerCase()).toContain('not learned');
	});

	it('tracks revision and geometry drift and keeps protected splits sealed', () => {
		const manifest = loadLockedManifest();
		const pins = currentPins();
		// Tools, directed, reference, and all 30 split script hashes still match the lock.
		expect(pins.tools).toBe(manifest.pins.tools);
		expect(pins.directed).toBe(manifest.pins.directed);
		expect(pins.reference).toBe(manifest.pins.reference);
		for (const split of SHUT) {
			for (const kind of KIND_NAMES) {
				const [id, hash] = scriptHash(kind, split);
				expect(manifest.scripts[id], id).toBe(hash);
			}
		}
		// Protected splits refuse to open without a picked artifact.
		expect(() => v2SeedsOf('final', { purpose: 'play', manifest })).toThrow(/stay shut/);
		expect(() => v2SeedsOf('reserve', { purpose: 'play', manifest })).toThrow(/stay shut/);
		// Geometry drift checker runs cleanly on development-01 without opening any held-out split.
		const dev01 = v1SeedsOf('development', { purpose: 'course' }).get('development-01')!;
		const print = printOf('development-01', dev01);
		expect(print.rounds).toBeGreaterThan(0);
		expect(Array.isArray(movedIn(print))).toBe(true);
	});
});

describe('options, precedence, fallback, and deployment caps (#4070)', () => {
	it('keeps Earth Directed C unchanged by default and respects precedence and fallback', () => {
		expect(pickSwarm('?biome=earth&cityseed=5')).toBe('C');
		expect(pickColony('?biome=earth&cityseed=5')).toBeNull();
		expect(pickColony('?biome=earth&cityseed=5&colony=reference')).toBe('reference');
		for (const sw of ['current', 'a', 'b', 'c'])
			expect(pickColony(`?biome=earth&cityseed=5&colony=reference&swarm=${sw}`), sw).toBeNull();
		expect(pickColony(worldCitySearch('?biome=earth&colony=reference', 5, true))).toBeNull();

		const store = (raw: string) => ({
			getItem: (k: string) => (k === EXPERIMENTS_KEY ? raw : null),
			setItem: () => undefined
		});
		expect(
			pickColony(experimentSearch('?biome=earth', loadExperiments(store('{"colony":"reference"}'))))
		).toBe('reference');
		for (const bad of ['{"colony":"learned"}', '{"colony":42}', 'not-json'])
			expect(
				pickColony(experimentSearch('?biome=earth', loadExperiments(store(bad)))),
				bad
			).toBeNull();

		// Invalid table falls back to Directed C untouched.
		const base = playableRules('?biome=earth&cityseed=5&death=off');
		expect(base.scouts?.colony).toBeUndefined();
		for (const bad of [
			null,
			{},
			{ ...CURIOUS_REFERENCE, version: 99 },
			{ ...CURIOUS_REFERENCE, weights: { ...CURIOUS_REFERENCE.weights, probe: -1 } },
			{ ...CURIOUS_REFERENCE, weights: { ...CURIOUS_REFERENCE.weights, extra: 0.5 } }
		])
			expect(colonised(base, '?colony=reference', bad)).toBe(base);
	});

	it('preserves production wave cap and bounded colony ledger limits', () => {
		expect(BUNCH_MOST).toBe(16);
		expect(Math.max(...Array.from({ length: 30 }, (_, i) => invidCount(i)))).toBe(16);
		expect(LIMITS.pending).toBe(64);
		expect(LIMITS.patches).toBe(16);
		expect(ATTENTION.most).toBe(4);
	});
});

describe('differential replay: playable game vs local server vs measured runner (#4070)', () => {
	const TICKS = 180;

	it('matches playable game, local server loopback, and runner bit-for-bit on directed and reference', () => {
		const c = make({
			scenario: 'ride',
			town: 5,
			rng: 1,
			scouts: 3,
			soldiers: 1,
			seconds: TICKS / 60,
			mind: 'B'
		});
		for (const [word, arm] of [
			['', 'directed'],
			['&colony=reference', 'reference']
		] as const) {
			const search = `?biome=earth&cityseed=5&death=off&bigger=waves${word}`;
			const rules = playableRules(search, 5, 1);
			const runnerSum = runCase({ ...c, colony: arm });

			// Direct stepRun on playable rules matches runner.ts bit-for-bit.
			let run = beginRun(c, rules);
			for (let t = 0; t < TICKS; t++) run = stepRun(run, handsAt(c.script, t), rules).run;
			expect(sha(run), `${arm} playable vs runner`).toBe(runnerSum.final);

			// Clean restart matches identically.
			let again = beginRun(c, rules);
			for (let t = 0; t < TICKS; t++) again = stepRun(again, handsAt(c.script, t), rules).run;
			expect(sha(again), `${arm} restart`).toBe(runnerSum.final);

			// Diagnostic trace recorder does not alter a single field of the run.
			if (arm === 'reference') {
				const rec = recorder(rules);
				let traced = beginRun(c, rules);
				for (let t = 0; t < TICKS; t++) {
					const step = stepRun(traced, handsAt(c.script, t), rules);
					rec.after(step);
					traced = step.run;
				}
				expect(sha(traced), 'trace invariance').toBe(runnerSum.final);
				expect(rec.trace().faults).toEqual([]);
			}
		}
	}, 60_000);

	it('keeps disabled path isolated and strips private colony state from client views', () => {
		const start: RunStart = { from: 'deck', speed: 0, stages: [] };
		const plain = playableRules('?biome=earth&cityseed=5&death=off');
		const unknown = playableRules('?biome=earth&cityseed=5&death=off&colony=evolved');
		const overridden = playableRules('?biome=earth&cityseed=5&death=off&colony=reference&swarm=c');

		const stepN = (rules: RunRules, n: number) => {
			let run = startRun(rules, start);
			for (let t = 0; t < n; t++) run = stepRun(run, hands(), rules).run;
			return run;
		};
		const baseRun = stepN(plain, 90);
		expect(baseRun.colony).toBeUndefined();
		expect(sha(stepN(unknown, 90))).toBe(sha(baseRun));
		expect(sha(stepN(overridden, 90))).toBe(sha(baseRun));

		// Local server loopback matches direct stepRun and never leaks colony/senses/attention to view.
		const refRules = playableRules('?biome=earth&cityseed=5&death=off&colony=reference');
		const server = createLocalServer();
		const client = createNetClient(createLoopback(server));
		let view = client.start(start, refRules);
		let direct = startRun(refRules, start);
		for (let t = 0; t < 60; t++) {
			view = client.step(view, hands(), refRules).run;
			direct = stepRun(direct, hands(), refRules).run;
		}
		expect(server.run!.colony).toEqual(direct.colony);
		expect(view).toEqual(viewOf(createWorld(direct), SOLO, refRules));
		expect(view).not.toHaveProperty('colony');
		for (const s of view.scouts!) {
			expect(s).not.toHaveProperty('senses');
			expect(s).not.toHaveProperty('attention');
		}
	}, 60_000);
});

describe('short play comparison links and v2 handoff index (#4070)', () => {
	function beginScene(scene: ColonyScene, colony: boolean, count = 5) {
		const link = playLinkOf(scene, colony, count, 5);
		const stage = pickShotColony(link)!;
		expect(stage).toEqual({ kind: 'swarm', scene, count });
		expect(isRunStart({ from: 'deck', speed: 0, stages: [stage] })).toBe(true);
		const rules = playableRules(`${link}&death=off`);
		const run = startRun(rules, { from: 'deck', speed: 0, stages: [stage], opened: true });
		return { rules, run };
	}

	it.each(COLONY_SCENES)(
		'%s: stages cleanly on open ground, identically for Directed C and opt-in reference',
		(scene) => {
			const ground = openGroundOf(town5Sim.layout, town5Sim.world);
			const dir = beginScene(scene, false, 5);
			const ref = beginScene(scene, true, 5);
			expect(ref.run.scouts).toEqual(dir.run.scouts);
			expect(ref.run.foot).toEqual(dir.run.foot);
			const scouts = dir.run.scouts!;
			expect(scouts.filter((s) => !s.kind)).toHaveLength(5);
			expect(scouts.filter((s) => s.kind === 'soldier')).toHaveLength(scene === 'soldier' ? 1 : 0);
			scouts.forEach((s, k) => {
				const f = ground.free(s.position);
				expect(Math.hypot(f.x - s.position.x, f.z - s.position.z)).toBeLessThan(1e-6);
				for (const o of scouts.slice(0, k))
					expect(
						Math.hypot(o.position.x - s.position.x, o.position.z - s.position.z)
					).toBeGreaterThan(3.9);
			});
		}
	);

	it('glass: concealed shot breaks the window and is sensed only under colony reference; sky miss stays quiet', () => {
		const fireAt1 = (colony: boolean, sky: boolean) => {
			const { rules, run: first } = beginScene('glass', colony, 5);
			const rec = colony ? recorder(rules) : null;
			// Clear birds on the sky miss so rooftop flocks do not mask the zero-impact check.
			let run: Run = sky ? { ...first, foot: { ...first.foot!, pitch: 1.1 }, birds: [] } : first;
			let broke = 0;
			let sensed = 0;
			let spotted = false;
			for (let t = 0; t < 45; t++) {
				const step = stepRun(run, hands({ shoot: () => t === 1 }), rules);
				rec?.after(step);
				run = step.run;
				broke += step.glass?.broke.length ?? 0;
				for (const s of run.scouts!) {
					sensed += s.senses?.length ?? 0;
					if (s.alert.state !== 'unaware') spotted = true;
				}
			}
			const trace = rec?.trace();
			const impacts = trace ? trace.happened.filter((h) => h.source === 'impact').length : 0;
			const impactIds = new Set(
				trace ? trace.happened.filter((h) => h.source === 'impact').map((h) => h.id) : []
			);
			const sensedImpact = trace
				? trace.senses.filter((r) => r.sensed && impactIds.has(r.of)).length
				: 0;
			return { broke, sensed, spotted, impacts, sensedImpact };
		};
		const hitRef = fireAt1(true, false);
		const hitDir = fireAt1(false, false);
		const missRef = fireAt1(true, true);
		expect(hitRef.broke).toBeGreaterThan(0);
		expect(hitRef.impacts).toBeGreaterThan(0);
		expect(hitRef.sensedImpact).toBeGreaterThan(0);
		expect(hitRef.spotted).toBe(false);
		expect(hitDir.broke).toBeGreaterThan(0);
		expect(hitDir.sensed).toBe(0);
		expect(missRef.broke).toBe(0);
		expect(missRef.impacts).toBe(0);
		expect(missRef.sensedImpact).toBe(0);
	});

	it('impact: concealed wall shot lands hand:strike without breaking glass, sensed only under colony reference', () => {
		const fire = (colony: boolean) => {
			const { rules, run: first } = beginScene('impact', colony, 5);
			let run = first;
			let broke = 0;
			let strikes = 0;
			let sensed = 0;
			let spotted = false;
			for (let t = 0; t < 45; t++) {
				const step = stepRun(run, hands({ shoot: () => t === 1 }), rules);
				run = step.run;
				broke += step.glass?.broke.length ?? 0;
				if (step.blaster?.shot?.lands === 'world') strikes++;
				for (const s of run.scouts!) {
					sensed += s.senses?.length ?? 0;
					if (s.alert.state !== 'unaware') spotted = true;
				}
			}
			return { broke, strikes, sensed, spotted };
		};
		const ref = fire(true);
		const dir = fire(false);
		expect(ref.broke).toBe(0);
		expect(ref.strikes).toBe(1);
		expect(ref.sensed).toBeGreaterThan(0);
		expect(ref.spotted).toBe(false);
		expect(dir.strikes).toBe(1);
		expect(dir.sensed).toBe(0);
	});

	it('blast: armed mine blows at 1.2 s with spare mine in hand, sensed only under colony reference', () => {
		const play = (colony: boolean) => {
			const { rules, run: first } = beginScene('blast', colony, 5);
			expect(first.mines?.held).toBe(true);
			let run = first;
			let blew = 0;
			let sensed = 0;
			for (let t = 0; t < 110; t++) {
				const step = stepRun(run, hands(), rules);
				run = step.run;
				blew += step.mines?.blew?.length ?? 0;
				for (const s of run.scouts!) sensed += s.senses?.length ?? 0;
			}
			return { blew, sensed };
		};
		const ref = play(true);
		const dir = play(false);
		expect(ref.blew).toBe(1);
		expect(ref.sensed).toBeGreaterThan(0);
		expect(dir.blew).toBe(1);
		expect(dir.sensed).toBe(0);
	});

	it('trail: riding on sand raises lingering dust sensed under reference; staying still raises none', () => {
		const ride = (colony: boolean, move: boolean) => {
			const { rules, run: first } = beginScene('trail', colony, 5);
			let run = first;
			let maxDust = 0;
			let sensed = 0;
			for (let t = 0; t < 180; t++) {
				const step = stepRun(
					run,
					hands({
						foot: () =>
							move && t < 120 ? { ...onFoot.STAND_STILL, gas: true } : onFoot.STAND_STILL,
						exit: () => t === 125
					}),
					rules
				);
				run = step.run;
				maxDust = Math.max(
					maxDust,
					run.colony?.patches.filter((p) => p.key.startsWith('dust:')).length ?? 0
				);
				for (const s of run.scouts!) sensed += s.senses?.length ?? 0;
			}
			return { maxDust, sensed };
		};
		const refMove = ride(true, true);
		const refStill = ride(true, false);
		const dirMove = ride(false, true);
		expect(refMove.maxDust).toBeGreaterThan(0);
		expect(refMove.sensed).toBeGreaterThan(0);
		expect(refStill.maxDust).toBe(0);
		expect(dirMove.maxDust).toBe(0);
		expect(dirMove.sensed).toBe(0);
	});

	it('soldier and decoy: Soldier loss cuts orders cleanly and thrown cell draws via older path', () => {
		// Soldier loss
		const { rules: sRules, run: sFirst } = beginScene('soldier', true, 5);
		let sRun = sFirst;
		let told = 0;
		const aimChief = (run: Run, t: number): RunInput => {
			const chief = run.scouts!.find((s) => s.kind === 'soldier');
			const { position: p, yaw, pitch } = run.foot!;
			if (!chief || !scoutUp(chief)) return hands();
			const [x, z] = [chief.position.x - p.x, chief.position.z - p.z];
			const off = Math.hypot(x, z);
			const turn = Math.atan2(x, z) - Math.atan2(SHOULDER.right, off) - yaw;
			const up = Math.atan2(
				chief.position.y + 1.6 - (p.y + onFoot.PILOT.height - 0.12 + SHOULDER.up),
				off
			);
			return hands({
				foot: () => ({
					...onFoot.STAND_STILL,
					turn: Math.atan2(Math.sin(turn), Math.cos(turn)),
					tilt: up - pitch
				}),
				shoot: () => t % 20 === 10
			});
		};
		for (let t = 0; t < 600; t++) {
			const step = stepRun(sRun, aimChief(sRun, t), sRules);
			sRun = step.run;
			told += sRun.scouts!.filter((s) => s.told).length;
		}
		const chief = sRun.scouts!.find((s) => s.kind === 'soldier');
		expect(chief && scoutUp(chief)).toBe(false);
		expect(told).toBeGreaterThan(0);
		expect(sRun.scouts!.some((s) => scoutUp(s) && s.told && s.told.phase !== 'lost')).toBe(false);

		// Decoy
		const { rules: dRules, run: dFirst } = beginScene('decoy', true, 5);
		expect(dFirst.cells?.belt).toBe(dFirst.cells?.whole);
		expect(dFirst.cells!.belt).toBeGreaterThan(8);
		let dRun = dFirst;
		let cracked = false;
		for (let t = 0; t < 240; t++) {
			const input =
				t < 20
					? hands({ foot: () => ({ ...onFoot.STAND_STILL, tilt: 0.42 / 20 }) })
					: hands({ exit: () => t === 30, exitHeld: () => t > 30 && t <= 60 });
			const step = stepRun(dRun, input, dRules);
			dRun = step.run;
			if (step.cells?.cracked?.length) cracked = true;
		}
		expect(cracked).toBe(true);
		// Thrown cell uses older pulse path and is never duplicated into colony patches.
		expect(dRun.colony?.patches.some((p) => p.key.includes('cell'))).toBe(false);
	});

	it('README.v2.md documents all five-minute blind links, six short play links, hashes, and checklist', () => {
		const doc = readFileSync(new URL('../README.v2.md', import.meta.url), 'utf8');
		for (const script of BLIND_SPECTATOR) {
			for (const side of SIDES) {
				expect(doc).toContain(`invidpose=replay:blind:${script}:${side}`);
				expect(['directed', 'reference']).toContain(playsOf(5, script, side));
			}
		}
		for (const link of playLinks(5)) expect(doc, link).toContain(link);
		expect(doc).toContain('cb5e6d91a08f3a04');
		expect(doc).toContain('e05a0a50c954bb39');
		expect(doc).toContain('9157718f587c56e62300191c6f92cc471f03fea0d505217275763082a43e383b');
		expect(doc).toContain('What changed');
		expect(doc).toContain('Where it began');
		expect(doc).toContain('Whether it spread');
		expect(doc).toContain('How it settled');
		// Confirm links(5) still includes the five-minute blind links too.
		const spectator = links(5);
		for (const script of BLIND_SPECTATOR)
			for (const side of SIDES)
				expect(spectator.some((l) => l.includes(`replay:blind:${script}:${side}`))).toBe(true);
	});
});
