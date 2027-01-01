import { describe, expect, it } from 'vitest';
import { ENFORCER, enforcerAt } from '../earth/enforcer';
import { royalAt } from '../earth/royal';
import { scoutAt } from '../earth/scout';
import { dataOf, townOf } from '../earth/scout.checks';
import { SOLDIER, soldierAt } from '../earth/soldier';
import { TROOPER, trooperAt } from '../earth/trooper';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { placePilot } from '../onfoot/placePilot';
import { code, hands } from '../players/hands.checks';
import { applyHit, stepRun, type Run, type RunStep } from '../run';
import { FILM_CLIPS, FOOTSTEP_OFFSET, NEW_SFX, PREVIOUS_SFX, clipStart } from './film';
import { ONFOOT_STEP, POD_STEP } from './foes';
import type { Ear } from './intruder';
import {
	INVID_OWN_STEP,
	INVID_STEP_CLIP,
	INVID_STEP_PACE,
	INVID_STEP_SPECS,
	INVID_STEPS_IDLE,
	classifyInvidSteps,
	hearInvidSteps,
	invidStepFalloff,
	invidStepStereoLufs,
	unvoicedScoutSteps,
	type InvidStepHeard,
	type InvidStepKind,
	type NonScoutStepKind
} from './invidSteps';

const EAR: Ear = {
	eye: { x: 0, y: 1.7, z: 0 },
	target: { x: 0, y: 1.7, z: 10 },
	up: { x: 0, y: 1, z: 0 }
};
const STILL = () => 0.5;
const at = (x: number, z = 0) => ({ x, y: 0, z });

describe('Earth Invid footsteps (#3746, #4382)', () => {
	const KINDS: readonly InvidStepKind[] = ['soldier', 'scout', 'shockTrooper', 'enforcer'];
	const NON_SCOUTS: readonly NonScoutStepKind[] = ['soldier', 'shockTrooper', 'enforcer'];

	it('keeps Scouts on the existing Zentraedi step clips and heavy pod tuning (#4382)', () => {
		const onFoot = hearInvidSteps(INVID_STEPS_IDLE, 0, [{ kind: 'scout', at: at(0, 10) }], EAR, {
			random: STILL
		});
		expect(onFoot.ownPlays).toEqual([]);
		expect(onFoot.plays).toHaveLength(1);
		expect(onFoot.plays[0]!.kind).toBe('step');
		expect(onFoot.plays[0]!.clip).toBe('mech_footstep');
		expect(onFoot.plays[0]!.offset).toBe(FOOTSTEP_OFFSET);
		expect(onFoot.plays[0]!.lowpass).toBe(POD_STEP.lowpassHz);
		expect(onFoot.plays[0]!.rate).toBeCloseTo(POD_STEP.rate, 1);

		const inMachine = hearInvidSteps(INVID_STEPS_IDLE, 0, [{ kind: 'scout', at: at(0, 10) }], EAR, {
			random: STILL,
			afoot: false,
			set: NEW_SFX
		}).plays[0]!;
		expect(inMachine.clip).toBe('mech_footstep_clean');
		expect(inMachine.offset).toBe(clipStart('mech_footstep_clean'));

		const prev = hearInvidSteps(INVID_STEPS_IDLE, 0, [{ kind: 'scout', at: at(0, 10) }], EAR, {
			random: STILL,
			afoot: false,
			set: PREVIOUS_SFX
		}).plays[0]!;
		expect(prev.clip).toBe('mech_footstep');
		expect(prev.offset).toBe(FOOTSTEP_OFFSET);

		const plain = hearInvidSteps(INVID_STEPS_IDLE, 0, [{ kind: 'scout', at: at(0, 10) }], EAR, {
			random: STILL,
			podStep: null
		}).plays[0]!;
		expect(plain.lowpass).toBeUndefined();
		expect(plain.rate).toBeCloseTo(1, 1);
	});

	it('plays David’s invid_step for every non-Scout walking/running Invid, synced to ground contact (#4382)', () => {
		for (const kind of NON_SCOUTS) {
			const out = hearInvidSteps(INVID_STEPS_IDLE, 0, [{ kind, at: at(0, 10) }], EAR, {
				random: STILL
			});
			expect(out.plays, `${kind} should not play Zentraedi step`).toEqual([]);
			expect(out.ownPlays).toHaveLength(1);
			const play = out.ownPlays[0]!;
			expect(play.kind).toBe(kind);
			expect(play.clip).toBe(INVID_STEP_CLIP.name);
			expect(play.offset).toBe(0);
			expect(play.rate).toBeCloseTo(INVID_OWN_STEP[kind].rate, 1);
			expect(play.duration).toBe(INVID_OWN_STEP[kind].duration);
		}
		// Lighter walkers pitch slightly higher; heavier walkers pitch deeper.
		expect(INVID_OWN_STEP.soldier.rate).toBeGreaterThan(INVID_OWN_STEP.shockTrooper.rate);
		expect(INVID_OWN_STEP.shockTrooper.rate).toBeGreaterThan(INVID_OWN_STEP.enforcer.rate);
	});

	it('keeps non-Scout flight landings on their existing Zentraedi landing sound (#4382)', () => {
		for (const kind of ['soldier', 'shockTrooper'] as const) {
			const landAt = at(4, 10);
			const walkAt = at(8, 10);
			const skyAt = at(20, 20);
			const classified = classifyInvidSteps(
				kind,
				[walkAt, landAt, skyAt],
				[skyAt],
				[{ kind: 'land', who: kind, at: landAt }]
			);
			expect(classified).toEqual([
				{ kind, at: walkAt },
				{ kind, at: landAt, landing: true }
			]);

			const landing = hearInvidSteps(
				INVID_STEPS_IDLE,
				0,
				[{ kind, at: landAt, landing: true }],
				EAR,
				{ random: STILL }
			);
			expect(landing.ownPlays).toEqual([]);
			expect(landing.plays).toHaveLength(1);
			expect(landing.plays[0]!.clip).toBe('mech_footstep');
			expect(landing.plays[0]!.offset).toBe(FOOTSTEP_OFFSET);
			expect(landing.plays[0]!.lowpass).toBe(POD_STEP.lowpassHz);
		}
	});

	it('scales perceived loudness and reach by size: Soldier < Scout < Shock Trooper < Enforcer', () => {
		const heardLufs = (kind: InvidStepKind, dist: number) => {
			const out = hearInvidSteps(INVID_STEPS_IDLE, 0, [{ kind, at: at(0, dist) }], EAR, {
				random: STILL
			});
			if (kind === 'scout') {
				const p = out.plays[0]!;
				return FILM_CLIPS[p.clip].lufs + 20 * Math.log10(p.gain);
			}
			const p = out.ownPlays[0]!;
			return invidStepStereoLufs() + 20 * Math.log10(p.gain);
		};

		const nearLufs = KINDS.map((kind) => heardLufs(kind, 4));
		for (let i = 1; i < nearLufs.length; i++)
			expect(nearLufs[i], `${KINDS[i]} louder than ${KINDS[i - 1]}`).toBeGreaterThan(
				nearLufs[i - 1]!
			);

		const midLufs = KINDS.map((kind) => heardLufs(kind, 30));
		for (let i = 1; i < midLufs.length; i++) expect(midLufs[i]).toBeGreaterThan(midLufs[i - 1]!);

		const reaches = KINDS.map((k) => INVID_STEP_SPECS[k].farthest);
		for (let i = 1; i < reaches.length; i++) expect(reaches[i]).toBeGreaterThan(reaches[i - 1]!);
	});

	it('pans to the Invid side, fades smoothly to silence at reach, and stays below the peak ceiling', () => {
		for (const kind of ['scout', 'enforcer'] as const) {
			const rightOut = hearInvidSteps(INVID_STEPS_IDLE, 0, [{ kind, at: at(20, 5) }], EAR, {
				random: STILL
			});
			const leftOut = hearInvidSteps(INVID_STEPS_IDLE, 0, [{ kind, at: at(-20, 5) }], EAR, {
				random: STILL
			});
			const right = kind === 'scout' ? rightOut.plays[0]! : rightOut.ownPlays[0]!;
			const left = kind === 'scout' ? leftOut.plays[0]! : leftOut.ownPlays[0]!;
			expect(right.pan).toBeGreaterThan(0.3);
			expect(left.pan).toBeLessThan(-0.3);
		}

		const spec = INVID_STEP_SPECS.scout;
		expect(invidStepFalloff(0, spec)).toBe(1);
		expect(invidStepFalloff(spec.near + spec.halfAt, spec)).toBeCloseTo(0.5, 6);
		expect(invidStepFalloff(spec.farthest - 1, spec)).toBeGreaterThan(0);
		expect(invidStepFalloff(spec.farthest - 1, spec)).toBeLessThan(0.05);
		expect(invidStepFalloff(spec.farthest, spec)).toBe(0);

		const loudEnforcer = hearInvidSteps(
			INVID_STEPS_IDLE,
			0,
			[{ kind: 'enforcer', at: at(0, 1) }],
			EAR,
			{ level: 4, random: STILL }
		).ownPlays[0]!;
		const peakDb = INVID_STEP_CLIP.peakDb + 20 * Math.log10(loudEnforcer.gain);
		expect(peakDb).toBeLessThanOrEqual(ONFOOT_STEP.peakDb + 1e-9);
	});

	it('keeps sixteen Scouts clear without masking a nearby Soldier or Enforcer (#3746, #4382)', () => {
		let state = INVID_STEPS_IDLE;
		const times: number[] = [];
		// Simulate 16 Scouts chasing for 4 seconds at 60 Hz (~47 steps/s raw).
		for (let f = 0; f < 240; f++) {
			const nowMs = (f * 1000) / 60;
			const heard: InvidStepHeard[] = [];
			for (let k = 0; k < 16; k++) {
				// Staggered strides, every ~343 ms (~20.6 ticks)
				if ((f + k * 7) % 21 === 0) {
					const angle = (k / 16) * Math.PI * 2;
					const dist = 7 + (k % 5) * 6;
					heard.push({
						kind: 'scout',
						at: at(Math.sin(angle) * dist, Math.cos(angle) * dist)
					});
				}
			}
			const out = hearInvidSteps(state, nowMs, heard, EAR, { random: STILL });
			state = out.state;
			expect(out.ownPlays).toEqual([]);
			expect(out.plays.length).toBeLessThanOrEqual(INVID_STEP_PACE.perFrame);
			for (const p of out.plays) {
				times.push(nowMs);
				// Trimmed Scout tail keeps overlapping voices from smearing into rumble.
				expect(p.duration).toBeDefined();
				expect(p.duration! / POD_STEP.rate).toBeLessThan(
					(INVID_STEP_PACE.gapMs.desktop * 2) / 1000
				);
			}
		}
		// Bounded cadence: never faster than one step per gapMs (so <= ~5/s, never 47/s mush).
		expect(times.length).toBeGreaterThanOrEqual(15);
		expect(times.length).toBeLessThanOrEqual(21);
		for (let i = 1; i < times.length; i++)
			expect(times[i]! - times[i - 1]!).toBeGreaterThanOrEqual(
				INVID_STEP_PACE.gapMs.desktop - 1e-6
			);

		// A Scout stepping right before a Soldier or Enforcer never silences their invid_step.
		const scoutPlay = hearInvidSteps(
			INVID_STEPS_IDLE,
			1000,
			[{ kind: 'scout', at: at(-8, 8) }],
			EAR,
			{ random: STILL }
		);
		expect(scoutPlay.plays).toHaveLength(1);
		const soldierPlay = hearInvidSteps(
			scoutPlay.state,
			1040,
			[{ kind: 'soldier', at: at(8, 8) }],
			EAR,
			{ random: STILL }
		);
		expect(soldierPlay.ownPlays).toHaveLength(1);
		expect(soldierPlay.ownPlays[0]!.clip).toBe('invid_step');
		// And a louder Enforcer stepping 40 ms after a Soldier cuts straight through.
		const enforcerPlay = hearInvidSteps(
			soldierPlay.state,
			1080,
			[{ kind: 'enforcer', at: at(12, 12) }],
			EAR,
			{ random: STILL }
		);
		expect(enforcerPlay.ownPlays).toHaveLength(1);
		expect(enforcerPlay.ownPlays[0]!.gain).toBeGreaterThan(soldierPlay.ownPlays[0]!.gain * 1.5);
	});

	it('sounds every footfall of one Shock Trooper walking or running alone, at every pace (#3732, #4382)', () => {
		for (const lowPower of [false, true])
			for (const [pace, speed] of Object.entries(TROOPER.walk)) {
				let state = INVID_STEPS_IDLE;
				let steps = 0;
				let played = 0;
				for (let f = 1; f <= 600; f++) {
					const walked = (t: number) => Math.floor((t * speed) / 60 / TROOPER.stride);
					if (walked(f) === walked(f - 1)) continue;
					steps++;
					const out = hearInvidSteps(
						state,
						(f * 1000) / 60,
						[{ kind: 'shockTrooper', at: at(0, 20) }],
						EAR,
						{ random: STILL, lowPower }
					);
					state = out.state;
					expect(out.plays).toEqual([]);
					played += out.ownPlays.length;
				}
				expect(steps).toBeGreaterThan(15);
				expect(played, pace).toBe(steps);
			}
	});

	it('picks the loudest non-Scout step in the same frame, resets on a new run clock, and stays silent without ear/level', () => {
		// Enforcer at 25 m beats a Soldier at 15 m in the same frame.
		const mixed = hearInvidSteps(
			INVID_STEPS_IDLE,
			0,
			[
				{ kind: 'soldier', at: at(-15, 0) },
				{ kind: 'enforcer', at: at(25, 0) }
			],
			EAR,
			{ random: STILL }
		);
		expect(mixed.ownPlays).toHaveLength(1);
		expect(mixed.ownPlays[0]!.kind).toBe('enforcer');
		expect(mixed.ownPlays[0]!.pan).toBeGreaterThan(0);

		// New run clock restarting below lastMs plays again immediately on both tracks.
		const first = hearInvidSteps(
			INVID_STEPS_IDLE,
			90_000,
			[
				{ kind: 'scout', at: at(0, 8) },
				{ kind: 'soldier', at: at(0, 8) }
			],
			EAR,
			{ random: STILL }
		);
		const restarted = hearInvidSteps(
			first.state,
			16,
			[
				{ kind: 'scout', at: at(0, 8) },
				{ kind: 'soldier', at: at(0, 8) }
			],
			EAR,
			{ random: STILL }
		);
		expect(restarted.plays).toHaveLength(1);
		expect(restarted.ownPlays).toHaveLength(1);

		expect(
			hearInvidSteps(INVID_STEPS_IDLE, 0, [{ kind: 'enforcer', at: at(0, 8) }], null).ownPlays
		).toEqual([]);
		expect(
			hearInvidSteps(INVID_STEPS_IDLE, 0, [{ kind: 'enforcer', at: at(0, 8) }], EAR, { level: 0 })
				.ownPlays
		).toEqual([]);
	});

	it('keeps walking Scout steps even when an Experimental Invid voice is active, skipping only voiced landings', () => {
		const walk = at(4, 8);
		const land = at(10, 2);
		const sky = at(50, 50);
		const voiced = [
			{ id: 1, what: 'step' as const, at: walk },
			{ id: 2, what: 'land' as const, at: land }
		];
		expect(unvoicedScoutSteps([walk, land, sky], voiced, [sky])).toEqual([walk]);
		// Without an active voice, flight landings still sound as steps.
		expect(unvoicedScoutSteps([walk, land, sky], null, [sky])).toEqual([walk, land]);
	});

	it('routes real-run footsteps to invid_step for non-Scouts and Zentraedi for Scouts, with zero airborne steps and unchanged landing/collapse events (#4382)', () => {
		const OPEN = '&saddlegun=off&bigger=waves';
		const { sim, world } = townOf(5, OPEN);
		const rules = buildCityRules(dataOf(5, OPEN), code, { sim });
		const STAND = hands();
		const base = placePilot(
			startRun(rules, { from: 'deck', speed: 0, stages: [] }),
			rules,
			{ x: 0, y: 0, z: 0 },
			0
		);

		const routeSteps = (step: RunStep): InvidStepHeard[] => {
			if (!step.scouts) return [];
			return [
				...unvoicedScoutSteps(step.scouts.steps ?? [], null, step.scouts.touched).map(
					(p): InvidStepHeard => ({ kind: 'scout', at: p })
				),
				...classifyInvidSteps(
					'soldier',
					step.scouts.walks ?? [],
					step.scouts.touched,
					step.tremors
				),
				...classifyInvidSteps(
					'shockTrooper',
					step.scouts.stomps ?? [],
					step.scouts.touched,
					step.tremors
				),
				...(step.scouts.heavy?.steps ?? []).map((p): InvidStepHeard => ({
					kind: 'enforcer',
					at: p
				}))
			];
		};

		const runWith = (scouts: NonNullable<Run['scouts']>, ticks: number) => {
			let run: Run = { ...base, scouts };
			let state = INVID_STEPS_IDLE;
			let scoutPlays = 0;
			let ownPlays = 0;
			const ownKinds = new Set<NonScoutStepKind>();
			const steps: RunStep[] = [];
			for (let t = 0; t < ticks && !run.death.mia; t++) {
				const step = stepRun(run, STAND, rules);
				steps.push(step);
				run = step.run;
				const heard = routeSteps(step);
				if (!heard.length) continue;
				// Place ear right beside the stepping Invid so distance never hides a step.
				const nearEar: Ear = {
					eye: { x: heard[0]!.at.x, y: 1.7, z: heard[0]!.at.z - 5 },
					target: { x: heard[0]!.at.x, y: 1.7, z: heard[0]!.at.z },
					up: { x: 0, y: 1, z: 0 }
				};
				const out = hearInvidSteps(state, run.clock, heard, nearEar, { random: STILL });
				state = out.state;
				scoutPlays += out.plays.length;
				ownPlays += out.ownPlays.length;
				for (const p of out.ownPlays) ownKinds.add(p.kind);
			}
			return { run, steps, scoutPlays, ownPlays, ownKinds };
		};

		// Scout walking -> Zentraedi only, zero invid_step.
		const scout = runWith([scoutAt(world, { x: -20, z: 0 }, Math.PI / 2, 1)], 180);
		expect(scout.scoutPlays).toBeGreaterThan(0);
		expect(scout.ownPlays).toBe(0);

		// Soldier walking -> invid_step only, zero Zentraedi.
		const soldier = runWith(
			[{ ...soldierAt(world, { x: -75, z: 0 }, Math.PI / 2, 2), flyMs: 1e9 }],
			240
		);
		expect(soldier.ownPlays).toBeGreaterThan(0);
		expect([...soldier.ownKinds]).toEqual(['soldier']);
		expect(soldier.scoutPlays).toBe(0);

		// Shock Trooper walking/running above ground -> invid_step only, zero Zentraedi.
		const upTrooper = trooperAt(world, { x: 0, z: 420 }, 0, 5);
		const trooper = runWith(
			[
				{
					...upTrooper,
					flyMs: 1e9,
					trooper: { ...upTrooper.trooper!, phase: 'up', sunk: 0, sunkBefore: 0 }
				}
			],
			240
		);
		expect(trooper.ownPlays).toBeGreaterThan(0);
		expect([...trooper.ownKinds]).toEqual(['shockTrooper']);
		expect(trooper.scoutPlays).toBe(0);

		// Enforcer walking -> invid_step only, zero Zentraedi.
		const enforcer = runWith(
			[{ ...enforcerAt(world, { x: -95, z: 0 }, Math.PI / 2, 3), flyMs: 1e9 }],
			240
		);
		expect(enforcer.ownPlays).toBeGreaterThan(0);
		expect([...enforcer.ownKinds]).toEqual(['enforcer']);
		expect(enforcer.scoutPlays).toBe(0);

		// Flying Royal Command Battloid -> zero footsteps of any kind.
		const royal = runWith([royalAt(world, { x: -30, z: 0 }, Math.PI / 2, 4, 14, 'pink')], 240);
		expect(royal.scoutPlays).toBe(0);
		expect(royal.ownPlays).toBe(0);

		// Airborne Soldier produces zero footsteps while in flight, and its flight landing uses
		// the existing Zentraedi landing path rather than invid_step.
		let flyingRun: Run = { ...base, scouts: [soldierAt(world, { x: 180, z: 0 }, Math.PI / 2, 6)] };
		let airSteps = 0;
		let landed = false;
		for (let t = 0; t < 60 * 90 && !landed; t++) {
			const step = stepRun(flyingRun, STAND, rules);
			const wasAir = flyingRun.scouts![0]!.flight?.phase === 'air';
			const nowAir = step.run.scouts![0]!.flight?.phase === 'air';
			const heard = routeSteps(step);
			if (wasAir && nowAir) {
				airSteps += heard.length;
			} else if (wasAir && !nowAir) {
				landed = true;
				expect(heard).toHaveLength(1);
				expect(heard[0]!.landing).toBe(true);
				const out = hearInvidSteps(INVID_STEPS_IDLE, step.run.clock, heard, {
					eye: { x: heard[0]!.at.x, y: 1.7, z: heard[0]!.at.z - 5 },
					target: heard[0]!.at,
					up: { x: 0, y: 1, z: 0 }
				});
				expect(out.ownPlays).toEqual([]);
				expect(out.plays).toHaveLength(1);
			}
			flyingRun = step.run;
		}
		expect(landed).toBe(true);
		expect(airSteps).toBe(0);

		// Killed Soldier & Enforcer collapse via unchanged crash events and emit zero footsteps.
		const killRun: Run = {
			...base,
			scouts: [
				soldierAt(world, { x: -20, z: 0 }, Math.PI / 2, 10),
				enforcerAt(world, { x: -40, z: 0 }, Math.PI / 2, 11)
			]
		};
		let deadRun = applyHit(
			killRun,
			{ victim: { kind: 'scout', id: 10 }, damage: SOLDIER.health * 2 },
			rules
		).run;
		deadRun = applyHit(
			deadRun,
			{ victim: { kind: 'scout', id: 11 }, damage: ENFORCER.health * 2 },
			rules
		).run;
		const collapse = runWith(deadRun.scouts!, 180);
		expect(collapse.ownPlays).toBe(0);
		expect(collapse.scoutPlays).toBe(0);
		expect(collapse.steps.some((s) => (s.scouts?.crashes?.length ?? 0) > 0)).toBe(true);
		expect(collapse.steps.some((s) => (s.scouts?.heavy?.crash?.length ?? 0) > 0)).toBe(true);
	});

	it('sounds every footfall of the one right behind on the ride, a pack about it and all (#4337)', () => {
		for (const lowPower of [false, true]) {
			let state = INVID_STEPS_IDLE;
			let heard = 0;
			// Flat out, a foot every 135 ms, and the pack's between.
			for (let k = 0; k < 20; k++) {
				const ms = k * 135;
				const chases = { kind: 'scout', at: at(0, -12 - k), chases: true } as const;
				const own = hearInvidSteps(state, ms, [{ kind: 'scout', at: at(0, -4) }, chases], EAR, {
					random: STILL,
					lowPower
				});
				heard += own.plays.length;
				// Its own, though another is nearer; over before its next, or the one after where two can sound.
				const [play] = own.plays;
				const lasts = (play!.duration! / play!.rate) * 1000;
				expect(lasts).toBeLessThan(lowPower ? 135 : 270);
				state = hearInvidSteps(own.state, ms + 60, [{ kind: 'scout', at: at(0, -30) }], EAR, {
					random: STILL,
					lowPower
				}).state;
			}
			expect(heard).toBe(20);
		}
		const one = (chases?: true) =>
			hearInvidSteps(
				INVID_STEPS_IDLE,
				0,
				[{ kind: 'scout', at: at(0, -8), ...(chases ? { chases } : {}) }],
				EAR,
				{ random: STILL }
			).plays[0]!.gain;
		expect(one(true)).toBeGreaterThan(one());
	});
});
