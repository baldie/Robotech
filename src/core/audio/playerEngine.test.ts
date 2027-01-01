/**
 * Player engine and distant battle audio gating (#4395): under City Section 2's
 * Victory and Run over (End run) screens, the jet loop and distant battle fall
 * silent across Fighter, Guardian, Battloid, and on foot, while space's flight
 * in through the SDF-1 doors (`mission.phase === 'ended'`) keeps its engine lit.
 */
import { describe, expect, it } from 'vitest';
import { wallBreach } from '../arrival/wall';
import { CITY, cityLayout } from '../city/layout';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { box } from '../collision/proxy';
import { SPOOL_SECONDS, stepThrust } from '../exhaust/plume';
import { createArcadeModel } from '../flight/arcade';
import { defaultGravity } from '../flight/gravity';
import { defaultTuning } from '../flight/model';
import { defaultGuardianTuning, stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import { fighterAim } from '../gun/gun';
import { roamRules, roamWorld } from '../guide/roam';
import { boulevardZ, leadRoute } from '../guide/route';
import type { InputIntent } from '../input/intent';
import { defaultMissionTuning } from '../mission/sequencer';
import { createPilot } from '../onfoot/pilot';
import {
	createRun,
	endlessRun,
	engineLit,
	quitRun,
	runThrust,
	stepRun,
	type Run,
	type RunInput,
	type RunRules
} from '../run';
import { WAVES } from '../waves/waves';
import { cityWorld } from '../world/city';
import { engineMix } from './engine';
import { engineSoundLit, waveSoundEnded } from './playerEngine';

const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const layout = cityLayout(7);
const doors = wallBreach(layout);
const route = leadRoute(doors, boulevardZ(layout, doors));
const street = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });
const roam = roamRules(roamWorld(layout, cityWorld(layout)));

function cityRules(over: Partial<RunRules> = {}): RunRules {
	return {
		fly: createArcadeModel(defaultTuning),
		hull: { sealed: passThrough, open: passThrough },
		flight: { ...defaultTuning },
		graze: { ...defaultGrazeTuning },
		mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
		intro: null,
		gravity: { ...defaultGravity },
		arrival: doors,
		lead: route,
		roam,
		guardian: {
			tuning: { ...defaultGuardianTuning },
			ground: [street],
			step: stepGuardian,
			aim: gunAim,
			fighterAim
		},
		waves: WAVES,
		raid: { hall: CITY, seed: () => 11 },
		...over
	};
}

const spaceRules: RunRules = {
	fly: createArcadeModel(defaultTuning),
	hull: { sealed: passThrough, open: passThrough },
	flight: { ...defaultTuning },
	graze: { ...defaultGrazeTuning },
	mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
	intro: null,
	gravity: null,
	guardian: null,
	waves: null
};

const level: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0.6, boost: false };
const idle: RunInput = { launch: () => false, intent: () => level };

function until(
	run: Run,
	rules: RunRules,
	done: (run: Run) => boolean,
	input: RunInput = idle,
	cap = 60 * 120
): Run {
	for (let i = 0; i < cap && !done(run); i++) run = stepRun(run, input, rules).run;
	return run;
}

/** Transforms a city run into `form` using real player presses (or steps out on foot). */
function inMode(rules: RunRules, mode: 'fighter' | 'guardian' | 'battloid' | 'foot'): Run {
	let run = createRun(rules, 'chase', 150);
	if (mode === 'fighter') return run;
	let pressed = false;
	run = until(
		run,
		rules,
		(now) => now.mode?.form === 'guardian' && now.mode.progress >= 1,
		{
			...idle,
			transform: () => {
				if (pressed) return false;
				pressed = true;
				return true;
			}
		},
		60 * 10
	);
	if (mode === 'guardian') return run;
	if (mode === 'foot') return { ...run, foot: createPilot({ x: 0, y: 0, z: 0 }, 0) };
	let stood = false;
	return until(
		run,
		rules,
		(now) => now.mode?.form === 'battloid' && now.mode.progress >= 1 && now.mode.stand >= 1,
		{
			...idle,
			battloid: () => {
				if (stood) return false;
				stood = true;
				return true;
			}
		},
		60 * 10
	);
}

/** Simulates engineAudio's spool for `seconds` and returns the settled jet and burner gains. */
function settledEngineGains(
	run: Run,
	rules: RunRules,
	throttle: number,
	seconds = 10
): { jetGain: number; burnerGain: number } {
	let thrust = 0.5;
	let running = 1;
	const lit = engineSoundLit(run, rules, {
		enginesLit: engineLit(run, null),
		craftGone: false
	});
	const target = runThrust(run, throttle, 0);
	const on = lit ? 1 : 0;
	for (let i = 0; i < seconds * 60; i++) {
		thrust = stepThrust(thrust, target, 1000 / 60, SPOOL_SECONDS);
		running = stepThrust(running, on, 1000 / 60, SPOOL_SECONDS);
		if (Math.abs(running - on) < 1e-4) running = on;
	}
	const mix = engineMix(thrust, running);
	return { jetGain: mix.jetGain, burnerGain: mix.burnerGain };
}

describe('player engine audio gate (#4395)', () => {
	it.each(['fighter', 'guardian', 'battloid', 'foot'] as const)(
		'silences the engine under Victory and End run in %s, while resuming in endless',
		(mode) => {
			const rules = cityRules();
			const base = inMode(rules, mode);

			// Active play: lit and sounding.
			expect(waveSoundEnded(base, rules)).toBe(false);
			expect(
				engineSoundLit(base, rules, { enginesLit: engineLit(base, null), craftGone: false })
			).toBe(true);
			expect(settledEngineGains(base, rules, 0.6).jetGain).toBeGreaterThan(0);

			// Victory pre-stamp: still flying the victory beat before the stamp lands.
			const preStamp: Run = {
				...base,
				waves: { index: 2, phase: 'won', phaseMs: WAVES.victoryMs - 200, escorts: [] }
			};
			expect(waveSoundEnded(preStamp, rules)).toBe(false);
			expect(
				engineSoundLit(preStamp, rules, { enginesLit: engineLit(preStamp, null), craftGone: false })
			).toBe(true);

			// Step past the victory stamp: world freezes, engine audio must shut off at every throttle.
			const stamped = until(
				preStamp,
				rules,
				(now) => (now.waves?.phaseMs ?? 0) >= WAVES.victoryMs + 100,
				idle,
				60 * 5
			);
			expect(waveSoundEnded(stamped, rules)).toBe(true);
			expect(
				engineSoundLit(stamped, rules, { enginesLit: engineLit(stamped, null), craftGone: false })
			).toBe(false);
			for (const throttle of [0, 0.6, 1]) {
				expect(settledEngineGains(stamped, rules, throttle)).toEqual({
					jetGain: 0,
					burnerGain: 0
				});
			}

			// Go endless: engine resumes.
			const endless = endlessRun(stamped);
			expect(endless.waves?.endless).toBeTruthy();
			expect(waveSoundEnded(endless, rules)).toBe(false);
			expect(
				engineSoundLit(endless, rules, { enginesLit: engineLit(endless, null), craftGone: false })
			).toBe(true);
			expect(settledEngineGains(endless, rules, 0.6).jetGain).toBeGreaterThan(0);

			// End run from ESC menu (`quitRun` immediately sets `quit: true`, next step sets `over: 'quit'`).
			const quitting = quitRun(endless);
			expect(quitting.waves?.quit).toBe(true);
			expect(waveSoundEnded(quitting, rules)).toBe(true);
			expect(
				engineSoundLit(quitting, rules, {
					enginesLit: engineLit(quitting, null),
					craftGone: false
				})
			).toBe(false);

			const over = stepRun(quitting, idle, rules).run;
			expect(over.waves?.over).toBe('quit');
			expect(waveSoundEnded(over, rules)).toBe(true);
			expect(
				engineSoundLit(over, rules, { enginesLit: engineLit(over, null), craftGone: false })
			).toBe(false);
			for (const throttle of [0, 0.6, 1]) {
				expect(settledEngineGains(over, rules, throttle)).toEqual({
					jetGain: 0,
					burnerGain: 0
				});
			}
		}
	);

	it('keeps the jet lit during the space mission ending flight through the doors', () => {
		const inSpace = createRun(spaceRules, 'chase', 150);
		const spaceEnded: Run = {
			...inSpace,
			mission: { ...inSpace.mission, phase: 'ended', phaseMs: 500 }
		};
		expect(waveSoundEnded(spaceEnded, spaceRules)).toBe(false);
		expect(
			engineSoundLit(spaceEnded, spaceRules, {
				enginesLit: engineLit(spaceEnded, null),
				craftGone: false
			})
		).toBe(true);
		expect(settledEngineGains(spaceEnded, spaceRules, 0.6).jetGain).toBeGreaterThan(0);
	});

	it('respects enginesLit (Earth noMachine / cold spare) and craftGone, and leaves dying to MIA hush', () => {
		const rules = cityRules();
		const base = createRun(rules, 'chase', 150);
		expect(engineSoundLit(base, rules, { enginesLit: false, craftGone: false })).toBe(false);
		expect(engineSoundLit(base, rules, { enginesLit: true, craftGone: true })).toBe(false);

		const onEarth: Run = { ...base, noMachine: true };
		expect(engineLit(onEarth, null)).toBe(false);
		expect(
			engineSoundLit(onEarth, rules, { enginesLit: engineLit(onEarth, null), craftGone: false })
		).toBe(false);

		// Dying (MIA) is hushed by miaHushed, not waveSoundEnded.
		const mia: Run = {
			...base,
			death: {
				...base.death,
				mia: { atMs: base.clock, afoot: false, at: base.craft.position, from: null }
			},
			waves: { ...base.waves!, over: 'mia' }
		};
		expect(waveSoundEnded(mia, rules)).toBe(false);
	});
});
