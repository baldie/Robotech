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
import { openGroundOf, STANDS, type Spot } from '../../../../src/core/earth/openGround';
import { herless } from '../../../../src/core/earth/regis';
import { SCOUT, scoutUp, type Scout } from '../../../../src/core/earth/scout';
import { pickSwarm, SWARM_TABLE } from '../../../../src/core/earth/swarmOption';
import { invidCount } from '../../../../src/core/earth/waveCounts';
import {
	EXPERIMENTS,
	EXPERIMENTS_KEY,
	experimentSearch,
	loadExperiments
} from '../../../../src/core/experiments';
import { CAMERA_FOV } from '../../../../src/core/sdf1';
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
import type { FootIntent } from '../../../../src/core/onfoot/pilot';
import { footCamera, footReach, SHOULDER } from '../../../../src/core/onfoot/camera';
import { hands } from '../../../../src/core/players/hands.checks';
import { createWorld, SOLO } from '../../../../src/core/players/world';
import { stepRun, type Run, type RunInput, type RunRules } from '../../../../src/core/run';
import { clear } from '../../../../src/core/world/occlusion';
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

/** `regis`: with her in it, as the game has her and the measured runs do not. */
function playableRules(search: string, seed = 5, rng = 1, regis = false): RunRules {
	const data = cityRulesData(search, { seed, lowPower: false, arrival: false, supplySeed: rng });
	const sim =
		seed === 5 ? town5Sim : citySim(data.search, seed, { lowPower: false, graze: data.graze });
	const rules = buildCityRules(data, CODE, { sim });
	return regis ? rules : herless(rules);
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
		// The link as it is opened (main.ts): nothing switched off for the test.
		const rules = playableRules(link, 5, 1, true);
		const run = startRun(rules, { from: 'deck', speed: 0, stages: [stage] });
		return { rules, run };
	}

	/**
	 * How much of `s` the player sees from the shoulder camera, 0..1: of its middle and its corners, those
	 * in the picture (a phone held upright has the narrowest) with nothing solid before them. Solid is all
	 * that stands in the town, cars, crates and posts too, where the game's own sight lines pass those.
	 */
	function inView(run: Run, rules: RunRules, s: Scout): number {
		const { tuning, world } = rules.foot!;
		const { x, y, z } = run.foot!.position;
		const { reach, up } = footReach(tuning);
		const near = world.near(x, z, Math.max(5, reach), y - 1, y + Math.max(tuning.height + 4, up));
		const { eye } = footCamera(run.foot!, null, 0, tuning, near, world.doorways?.(x, z));
		const { occluders } = rules.scouts!.world.sight;
		const all = { stop: STANDS, pass: 0 };
		const solid = { ...occluders, masks: { ...occluders.masks, enemySight: all } };
		const [wide, high, long] = [SCOUT.size.x / 2, SCOUT.size.y, SCOUT.size.z / 2].map(
			(d) => d * 0.9
		);
		const [c, n] = [Math.cos(s.heading), Math.sin(s.heading)];
		const points = [
			[0, 0.5, 0],
			...[-1, 1].flatMap((i) => [-1, 1].flatMap((k) => [0.2, 1].map((j) => [i, j, k])))
		].map(([i, j, k]) => ({
			x: s.position.x + i! * wide! * c + k! * long! * n,
			y: s.position.y + j! * high!,
			z: s.position.z - i! * wide! * n + k! * long! * c
		}));
		const shown = points.filter((p) => {
			const off = Math.atan2(p.x - eye.x, p.z - eye.z) - run.foot!.yaw;
			const framed = Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) < CAMERA_FOV / 2;
			return framed && clear(solid, eye, p, 'enemySight');
		});
		return shown.length / points.length;
	}

	/** A scene played by `input`, and what whoever watches it would see of its Scouts. */
	function watch(
		scene: ColonyScene,
		colony: boolean,
		ticks: number,
		input: (t: number) => RunInput,
		{ count = 5, pitch }: { readonly count?: number; readonly pitch?: number } = {}
	) {
		const { rules, run: first } = beginScene(scene, colony, count);
		const rec = colony ? recorder(rules) : null;
		let run: Run = pitch === undefined ? first : { ...first, foot: { ...first.foot!, pitch } };
		/** The tick each first did something about a thing it noticed. */
		const reacted = new Map<number, number>();
		/** The least the player saw of each while it was at that, of all its moments. */
		const shown = new Map<number, number>();
		const where: Spot[][] = [];
		let alerted: number | null = null;
		let [broke, strikes, sensed] = [0, 0, 0];
		for (let t = 0; t < ticks; t++) {
			const step = stepRun(run, input(t), rules);
			rec?.after(step);
			run = step.run;
			broke += step.glass?.broke.length ?? 0;
			if (step.blaster?.shot?.lands === 'world') strikes++;
			for (const s of run.scouts!) {
				sensed += s.senses?.length ?? 0;
				if (s.attention?.doing) {
					if (!reacted.has(s.id)) reacted.set(s.id, t);
					shown.set(s.id, Math.min(shown.get(s.id) ?? 1, inView(run, rules, s)));
				}
				// Seeing the pilot is enough: curiosity gives way to that at once (colony/attend `holdOf`).
				if (s.alert.state !== 'unaware' || s.alert.sees) alerted ??= t;
			}
			where.push(run.scouts!.map((s) => ({ x: s.position.x, z: s.position.z })));
		}
		const trace = rec?.trace();
		const toldOf = (key: string) =>
			(trace?.happened ?? [])
				.filter((h) => h.key.startsWith(key))
				.flatMap((h) => trace!.senses.filter((r) => r.of === h.id && r.sensed)).length;
		return { run, alerted, reacted, shown, where, broke, strikes, sensed, toldOf };
	}
	/** The furthest any Scout is from where it is in the other run, at one and the same time (m). */
	const parted = (a: readonly Spot[][], b: readonly Spot[][]) =>
		Math.max(
			...a.flatMap((at, t) => at.map((p, k) => Math.hypot(p.x - b[t]![k]!.x, p.z - b[t]![k]!.z)))
		);
	const fireAt = (at: number) => (t: number) => hands({ shoot: () => t === at });
	/** How long after the cue nobody may have found the pilot: time to watch all of the reaction. */
	const WATCHED = 480;
	/** In plain view while it moves about: no more than a lamp post or the like before some of it. */
	const PLAIN = 0.75;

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

	// At once, as a person would, and as one who looks round first (#4432's review: it was only ever at once).
	it.each([
		['glass', 1, 5],
		['glass', 120, 5],
		['glass', 900, 5],
		['glass', 1, 15],
		['glass', 55, 15],
		['impact', 1, 5],
		['impact', 120, 5],
		['impact', 900, 5],
		['impact', 120, 15]
	] as const)(
		'%s: a shot on tick %i has its %i Scouts look to it under colony reference alone, and finds nobody out',
		(scene, at, count) => {
			const ref = watch(scene, true, at + WATCHED, fireAt(at), { count });
			const dir = watch(scene, false, at + WATCHED, fireAt(at), { count });
			for (const [arm, { alerted, broke, strikes }] of Object.entries({ ref, dir })) {
				expect(alerted, `${arm}: found out`).toBeNull();
				expect(broke > 0, `${arm}: glass`).toBe(scene === 'glass');
				expect(strikes, `${arm}: strikes`).toBe(1);
			}
			// Before the player's own eyes, from first to last: they were once all behind a garage (#4432's second review).
			const { rules, run } = beginScene(scene, true, count);
			for (const s of run.scouts!) expect(inView(run, rules, s), `${s.id} at first`).toBe(1);
			for (const [id, least] of ref.shown) expect(least, `${id} at it`).toBeGreaterThan(PLAIN);
			// ...and with something to see from there: a turned head is not much at that distance.
			const from = ref.where[at]!;
			const moved = from.filter((p, k) =>
				ref.where
					.slice(at, at + 150)
					.some((now) => Math.hypot(now[k]!.x - p.x, now[k]!.z - p.z) > 1.5)
			);
			expect(moved.length, 'seen to move').toBeGreaterThanOrEqual(3);
			expect(ref.toldOf('hand:muzzle')).toBe(0);
			expect(ref.toldOf(scene === 'glass' ? 'pane:' : 'hand:strike')).toBeGreaterThanOrEqual(5);
			const when = [...ref.reacted.values()];
			expect(when.length).toBeGreaterThanOrEqual(5);
			expect(Math.min(...when)).toBeGreaterThan(at);
			expect(Math.min(...when)).toBeLessThan(at + 60);
			expect(parted(ref.where, dir.where)).toBeGreaterThan(3);
			expect(dir.sensed).toBe(0);
			expect(dir.reacted.size).toBe(0);
		},
		60_000
	);

	it.each(['glass', 'impact'] as const)(
		'%s: nothing comes of no shot, nor of one into the open sky',
		(scene) => {
			for (const quiet of [
				watch(scene, true, 1200, () => hands()),
				watch(scene, true, 120 + WATCHED, fireAt(120), { pitch: 1.1 })
			]) {
				expect(quiet.alerted).toBeNull();
				expect(quiet.broke + quiet.strikes).toBe(0);
				expect(quiet.sensed).toBe(0);
				expect(quiet.reacted.size).toBe(0);
			}
		},
		60_000
	);

	it('blast: armed mine blows at 1.2 s with spare mine in hand, looked to only under colony reference', () => {
		expect(beginScene('blast', true).run.mines?.held).toBe(true);
		const [ref, dir] = [true, false].map((colony) => watch('blast', colony, 240, () => hands()));
		expect(ref!.toldOf('mine:')).toBeGreaterThan(0);
		expect(Math.min(...ref!.reacted.values())).toBeGreaterThanOrEqual(72);
		expect(ref!.alerted).toBeNull();
		for (const [id, least] of ref!.shown) expect(least, `${id} at it`).toBeGreaterThan(PLAIN);
		expect(parted(ref!.where, dir!.where)).toBeGreaterThan(3);
		expect(dir!.alerted).toBeNull();
		expect(dir!.sensed + dir!.reacted.size).toBe(0);
	}, 60_000);

	const held = (foot: Partial<FootIntent>) => () =>
		hands({ foot: () => ({ ...onFoot.STAND_STILL, ...foot }) });
	it.each([
		['hands off', {}],
		['the throttle down', { gas: true }]
	] as const)(
		'trail: the dust of a bike rolling dry, %s, stops the Scouts under colony reference alone',
		(_, foot) => {
			const ref = watch('trail', true, WATCHED, held(foot));
			const dir = watch('trail', false, WATCHED, held(foot));
			expect(ref.alerted).toBeNull();
			expect(dir.alerted).toBeNull();
			expect(ref.toldOf('dust:')).toBeGreaterThan(0);
			expect(ref.reacted.size).toBeGreaterThanOrEqual(4);
			expect(parted(ref.where, dir.where)).toBeGreaterThan(10);
			expect(dir.sensed + dir.reacted.size).toBe(0);
			// What was before them has settled, and they are about their rounds again: none of it led to the bike.
			expect(ref.run.scouts!.every((s) => !s.attention?.doing)).toBe(true);
		},
		60_000
	);

	it('trail: braked to a stop instead, the pilot is seen, and that takes their mind off the dust', () => {
		const ref = watch('trail', true, WATCHED, held({ forward: -1 }));
		expect(ref.reacted.size).toBeGreaterThan(0);
		expect(ref.alerted).toBeGreaterThan(Math.min(...ref.reacted.values()));
		const after = ref.run.scouts!.filter((s) => s.alert.state !== 'unaware');
		expect(after.length).toBeGreaterThan(0);
		expect(after.every((s) => !s.attention?.doing)).toBe(true);
	}, 60_000);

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
