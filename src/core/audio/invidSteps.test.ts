import { describe, expect, it } from 'vitest';
import { enforcerAt } from '../earth/enforcer';
import { royalAt } from '../earth/royal';
import { scoutAt } from '../earth/scout';
import { dataOf, townOf } from '../earth/scout.checks';
import { soldierAt } from '../earth/soldier';
import { TROOPER } from '../earth/trooper';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { placePilot } from '../onfoot/placePilot';
import { code, hands } from '../players/hands.checks';
import { stepRun, type Run } from '../run';
import { FILM_CLIPS, FOOTSTEP_OFFSET, NEW_SFX, PREVIOUS_SFX, clipStart } from './film';
import { ONFOOT_STEP, POD_STEP } from './foes';
import type { Ear } from './intruder';
import {
	INVID_STEP_PACE,
	INVID_STEP_SPECS,
	INVID_STEPS_IDLE,
	hearInvidSteps,
	invidStepFalloff,
	unvoicedScoutSteps,
	type InvidStepHeard,
	type InvidStepKind
} from './invidSteps';

const EAR: Ear = {
	eye: { x: 0, y: 1.7, z: 0 },
	target: { x: 0, y: 1.7, z: 10 },
	up: { x: 0, y: 1, z: 0 }
};
const STILL = () => 0.5;
const at = (x: number, z = 0) => ({ x, y: 0, z });

describe('Earth Invid footsteps (#3746)', () => {
	const KINDS: readonly InvidStepKind[] = ['soldier', 'scout', 'shockTrooper', 'enforcer'];

	it('plays every walking Invid kind with the existing Zentraedi step clips and heavy pod tuning', () => {
		for (const kind of KINDS) {
			const onFoot = hearInvidSteps(INVID_STEPS_IDLE, 0, [{ kind, at: at(0, 10) }], EAR, {
				random: STILL
			}).plays[0]!;
			expect(onFoot.kind).toBe('step');
			expect(onFoot.clip).toBe('mech_footstep');
			expect(onFoot.offset).toBe(FOOTSTEP_OFFSET);
			expect(onFoot.lowpass).toBe(POD_STEP.lowpassHz);
			expect(onFoot.rate).toBeCloseTo(POD_STEP.rate, 1);

			const inMachine = hearInvidSteps(INVID_STEPS_IDLE, 0, [{ kind, at: at(0, 10) }], EAR, {
				random: STILL,
				afoot: false,
				set: NEW_SFX
			}).plays[0]!;
			expect(inMachine.clip).toBe('mech_footstep_clean');
			expect(inMachine.offset).toBe(clipStart('mech_footstep_clean'));

			const prev = hearInvidSteps(INVID_STEPS_IDLE, 0, [{ kind, at: at(0, 10) }], EAR, {
				random: STILL,
				afoot: false,
				set: PREVIOUS_SFX
			}).plays[0]!;
			expect(prev.clip).toBe('mech_footstep');
			expect(prev.offset).toBe(FOOTSTEP_OFFSET);

			const plain = hearInvidSteps(INVID_STEPS_IDLE, 0, [{ kind, at: at(0, 10) }], EAR, {
				random: STILL,
				podStep: null
			}).plays[0]!;
			expect(plain.lowpass).toBeUndefined();
			expect(plain.rate).toBeCloseTo(1, 1);
		}
	});

	it('scales loudness and reach by size: Soldier < Scout < Shock Trooper < Enforcer', () => {
		const nearGains = KINDS.map(
			(kind) =>
				hearInvidSteps(INVID_STEPS_IDLE, 0, [{ kind, at: at(0, 4) }], EAR, { random: STILL })
					.plays[0]!.gain
		);
		for (let i = 1; i < nearGains.length; i++)
			expect(nearGains[i], `${KINDS[i]} louder than ${KINDS[i - 1]}`).toBeGreaterThan(
				nearGains[i - 1]!
			);

		const midGains = KINDS.map(
			(kind) =>
				hearInvidSteps(INVID_STEPS_IDLE, 0, [{ kind, at: at(0, 30) }], EAR, { random: STILL })
					.plays[0]!.gain
		);
		for (let i = 1; i < midGains.length; i++) expect(midGains[i]).toBeGreaterThan(midGains[i - 1]!);

		const reaches = KINDS.map((k) => INVID_STEP_SPECS[k].farthest);
		for (let i = 1; i < reaches.length; i++) expect(reaches[i]).toBeGreaterThan(reaches[i - 1]!);
	});

	it('pans to the Invid side, fades smoothly to silence at reach, and stays below the peak ceiling', () => {
		const right = hearInvidSteps(INVID_STEPS_IDLE, 0, [{ kind: 'scout', at: at(20, 5) }], EAR, {
			random: STILL
		}).plays[0]!;
		const left = hearInvidSteps(INVID_STEPS_IDLE, 0, [{ kind: 'scout', at: at(-20, 5) }], EAR, {
			random: STILL
		}).plays[0]!;
		expect(right.pan).toBeGreaterThan(0.3);
		expect(left.pan).toBeLessThan(-0.3);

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
		).plays[0]!;
		const peakDb = FILM_CLIPS[loudEnforcer.clip].peakDb + 20 * Math.log10(loudEnforcer.gain);
		expect(peakDb).toBeLessThanOrEqual(ONFOOT_STEP.peakDb + 1e-9);
	});

	it('keeps sixteen Scouts at once clear, never turns into mush, and lets a louder Enforcer cut through', () => {
		let state = INVID_STEPS_IDLE;
		const times: number[] = [];
		const pans: number[] = [];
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
			expect(out.plays.length).toBeLessThanOrEqual(INVID_STEP_PACE.perFrame);
			for (const p of out.plays) {
				times.push(nowMs);
				pans.push(p.pan);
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

		// A nearby Enforcer stepping 40 ms after a Scout still cuts straight through.
		const scoutPlay = hearInvidSteps(
			INVID_STEPS_IDLE,
			1000,
			[{ kind: 'scout', at: at(-10, 10) }],
			EAR,
			{ random: STILL }
		);
		expect(scoutPlay.plays).toHaveLength(1);
		const enforcerPlay = hearInvidSteps(
			scoutPlay.state,
			1040,
			[{ kind: 'enforcer', at: at(12, 12) }],
			EAR,
			{ random: STILL }
		);
		expect(enforcerPlay.plays).toHaveLength(1);
		expect(enforcerPlay.plays[0]!.gain).toBeGreaterThan(scoutPlay.plays[0]!.gain * 1.5);
	});

	it('sounds every step of one Shock Trooper walking alone, at every pace it walks (#3732)', () => {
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
					played += out.plays.length;
				}
				expect(steps).toBeGreaterThan(15);
				expect(played, pace).toBe(steps);
			}
	});

	it('picks the loudest step in the same frame, resets on a new run clock, and stays silent without ear/level', () => {
		// Enforcer at 25 m beats a Scout at 15 m in the same frame.
		const mixed = hearInvidSteps(
			INVID_STEPS_IDLE,
			0,
			[
				{ kind: 'scout', at: at(-15, 0) },
				{ kind: 'enforcer', at: at(25, 0) }
			],
			EAR,
			{ random: STILL }
		);
		expect(mixed.plays).toHaveLength(1);
		expect(mixed.plays[0]!.pan).toBeGreaterThan(0);

		// New run clock restarting below lastMs plays again immediately.
		const first = hearInvidSteps(INVID_STEPS_IDLE, 90_000, [{ kind: 'scout', at: at(0, 8) }], EAR, {
			random: STILL
		});
		const restarted = hearInvidSteps(first.state, 16, [{ kind: 'scout', at: at(0, 8) }], EAR, {
			random: STILL
		});
		expect(restarted.plays).toHaveLength(1);

		expect(
			hearInvidSteps(INVID_STEPS_IDLE, 0, [{ kind: 'scout', at: at(0, 8) }], null).plays
		).toEqual([]);
		expect(
			hearInvidSteps(INVID_STEPS_IDLE, 0, [{ kind: 'scout', at: at(0, 8) }], EAR, { level: 0 })
				.plays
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

	it('hears Scout, Soldier and Enforcer walking in real runs, and zero steps from a flying Royal Command Battloid', () => {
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

		const runWith = (scouts: NonNullable<Run['scouts']>, ticks: number) => {
			let run: Run = { ...base, scouts };
			const heard: InvidStepHeard[] = [];
			for (let t = 0; t < ticks && !run.death.mia; t++) {
				const step = stepRun(run, STAND, rules);
				run = step.run;
				if (!step.scouts) continue;
				for (const p of step.scouts.steps ?? []) heard.push({ kind: 'scout', at: p });
				for (const p of step.scouts.walks ?? []) heard.push({ kind: 'soldier', at: p });
				for (const p of step.scouts.stomps ?? []) heard.push({ kind: 'shockTrooper', at: p });
				for (const p of step.scouts.heavy?.steps ?? []) heard.push({ kind: 'enforcer', at: p });
			}
			return heard;
		};

		const scoutSteps = runWith([scoutAt(world, { x: -20, z: 0 }, Math.PI / 2, 1)], 180);
		expect(scoutSteps.some((h) => h.kind === 'scout')).toBe(true);

		const soldierSteps = runWith(
			[{ ...soldierAt(world, { x: -75, z: 0 }, Math.PI / 2, 2), flyMs: 1e9 }],
			240
		);
		expect(soldierSteps.some((h) => h.kind === 'soldier')).toBe(true);

		const enforcerSteps = runWith(
			[{ ...enforcerAt(world, { x: -95, z: 0 }, Math.PI / 2, 3), flyMs: 1e9 }],
			240
		);
		expect(enforcerSteps.some((h) => h.kind === 'enforcer')).toBe(true);

		const royalSteps = runWith([royalAt(world, { x: -30, z: 0 }, Math.PI / 2, 4, 14, 'pink')], 240);
		expect(royalSteps).toEqual([]);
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
