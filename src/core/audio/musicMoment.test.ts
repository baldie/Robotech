// Music moments (#3719) driven by real Earth and Macross City runs stepped through `stepRun`.
import { describe, expect, it } from 'vitest';
import { allFoes, idOf } from '../body/foes';
import { citySim } from '../city/simCity';
import { createAlert } from '../guide/alert';
import { enforcerAt } from '../earth/enforcer';
import {
	begin,
	hidden,
	kill,
	killAll,
	READY,
	RIDE,
	rules,
	rulesFor,
	STILL,
	up,
	world
} from '../earth/invidWaves.checks';
import { royalAt } from '../earth/royal';
import { scoutAt } from '../earth/scout';
import { trooperAt } from '../earth/trooper';
import { STEP_MS } from '../loop';
import { cityRulesData } from '../net';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { placePilot } from '../onfoot/placePilot';
import { code, hands } from '../players/hands.checks';
import { applyHit, stepRun, type Run, type RunInput, type RunRules } from '../run';
import type { MusicMomentId } from './customMusic';
import {
	finishMusicOneshot,
	inBattle,
	MUSIC_MOMENT_IDLE,
	resolveMusicPlayback,
	stepMusicMoment,
	type MusicMomentState
} from './musicMoment';

function driveEarth(
	run: Run,
	state: MusicMomentState,
	ticks: number,
	input: RunInput = STILL,
	r: RunRules = rules
): { run: Run; state: MusicMomentState; seen: MusicMomentId[] } {
	const seen: MusicMomentId[] = [];
	for (let t = 0; t < ticks && !run.death.mia; t++) {
		const step = stepRun(run, input, r);
		run = step.run;
		state = stepMusicMoment(state, { biome: 'earth', run, step, rules: r, stepMs: STEP_MS });
		seen.push(state.active);
	}
	return { run, state, seen };
}

describe('Earth music moments through stepRun (#3719)', () => {
	it('picks calm between waves, new wave on breach, wave complete on clear, and returns to calm after each one-shot', () => {
		// Start in the lull between waves, walking unthreatened.
		const lullRules = rulesFor('&at=chase&wave=lull');
		let run = startRun(lullRules, { from: 'deck', speed: 0, stages: [] });
		run = hidden(run, { x: 0, y: 0, z: 0 });
		let state = MUSIC_MOMENT_IDLE;

		({ run, state } = driveEarth(run, state, 10, STILL, lullRules));
		expect(state.loop).toBe('earthCalm');
		expect(state.active).toBe('earthCalm');

		// Call the next wave (wave 2: 4 Scouts coming down out of the sky far out on the sand).
		({ run, state } = driveEarth(run, state, 2, READY, lullRules));
		expect(run.waves?.phase).toBe('fighting');
		expect(state.oneshot).toBe('earthNewWave');
		expect(state.active).toBe('earthNewWave');

		// When the one-shot finishes while the incoming wave is still far away and unknown, music returns to calm (no giveaway).
		state = finishMusicOneshot(state);
		expect(state.oneshot).toBeNull();
		expect(state.active).toBe('earthCalm');

		// Defeat the whole wave: `biome_wave_complete` fires once, and after it ends returns cleanly to calm.
		run = killAll(run);
		({ state } = driveEarth(run, state, 2, STILL, lullRules));
		expect(state.oneshot).toBe('waveComplete');
		expect(state.active).toBe('waveComplete');

		state = finishMusicOneshot(state);
		expect(state.active).toBe('earthCalm');
	});

	it('picks stealth when an Invid prowls or peeks in windows, and never flickers as it goes in and out of view', () => {
		const lullRules = rulesFor('&at=chase&wave=lull');
		const base = hidden(startRun(lullRules, { from: 'deck', speed: 0, stages: [] }), {
			x: -20,
			y: 0,
			z: 0
		});
		// A Scout standing in clear view down the street, then peeking into a house nearby.
		const prowler = scoutAt(world, { x: -50, z: 0 }, Math.PI / 2, 10);
		let run: Run = { ...base, scouts: [prowler] };
		let state = MUSIC_MOMENT_IDLE;

		({ run, state } = driveEarth(run, state, 5, STILL, lullRules));
		expect(state.active).toBe('earthStealth');

		// Also recognises a Scout actively peeking into a nearby house window through walls.
		const peeking = {
			...prowler,
			position: { x: -20, y: 0, z: 32 },
			mind: { ...prowler.mind, peek: 0 }
		};
		({ run, state } = driveEarth({ ...run, scouts: [peeking] }, state, 5, STILL, lullRules));
		expect(state.active).toBe('earthStealth');

		// Move the Invid out of view (behind buildings / far away) for 3 seconds, then back into view,
		// and repeat: per-Invid memory + calm-down hysteresis must keep the song steady without flipping.
		const flips: MusicMomentId[] = [];
		for (let cycle = 0; cycle < 3; cycle++) {
			const away = scoutAt(world, { x: -20, z: 140 }, 0, 10);
			const outOfView = driveEarth({ ...run, scouts: [away] }, state, 60 * 3, STILL, lullRules);
			run = outOfView.run;
			state = outOfView.state;
			flips.push(...outOfView.seen);

			const backInView = driveEarth(
				{ ...run, scouts: [scoutAt(world, { x: -45, z: 0 }, Math.PI / 2, 10)] },
				state,
				30,
				STILL,
				lullRules
			);
			run = backInView.run;
			state = backInView.state;
			flips.push(...backInView.seen);
		}
		expect(new Set(flips)).toEqual(new Set(['earthStealth']));
	});

	it('gives nothing away about distant hidden or buried Invid the player cannot know of', () => {
		const lullRules = rulesFor('&at=chase&wave=lull');
		const base = hidden(startRun(lullRules, { from: 'deck', speed: 0, stages: [] }), {
			x: 0,
			y: 0,
			z: 0
		});
		// Pack of powerful Invid far beyond sight/hearing + a buried Shock Trooper right nearby.
		const farEnforcer = enforcerAt(world, { x: 260, z: 260 }, 0, 20);
		const farRoyal = royalAt(world, { x: -260, z: -260 }, 0, 21, 20, 'pink');
		const hiddenTrooper = trooperAt(world, { x: 18, z: 0 }, 0, 22, false);
		const run: Run = { ...base, scouts: [farEnforcer, farRoyal, hiddenTrooper] };

		const { state } = driveEarth(run, MUSIC_MOMENT_IDLE, 30, STILL, lullRules);
		expect(state.active).toBe('earthCalm');
	});

	it('picks battle immediately when transforming the Cyclone into armour during a wave', () => {
		let run = begin();
		let state = MUSIC_MOMENT_IDLE;

		// Ride briefly with the chaser behind -> stealth tension while unarmoured.
		({ run, state } = driveEarth(run, state, 10, RIDE));
		expect(state.active).toBe('earthStealth');

		// Press Transform to fold the Cyclone into battle armour.
		const TRANSFORM = hands({ transform: () => true });
		({ run, state } = driveEarth(run, state, 1, TRANSFORM));
		expect(state.active).toBe('earthBattle');

		// Stays in battle as the armour finishes standing up.
		({ state } = driveEarth(run, state, 30, STILL));
		expect(state.active).toBe('earthBattle');
	});

	it('picks triumph when multiple Invid go down mid-wave and returns to what fits after', () => {
		// Wave 2 has 4 Scouts; down 2 nearby while 2 remain alive.
		const wave2Rules = rulesFor('&at=chase&wave=2');
		let run = hidden(startRun(wave2Rules, { from: 'deck', speed: 0, stages: [] }), {
			x: -20,
			y: 0,
			z: 0
		});
		const four = [
			scoutAt(world, { x: -40, z: 0 }, Math.PI / 2, 1),
			scoutAt(world, { x: -46, z: 4 }, Math.PI / 2, 2),
			scoutAt(world, { x: -55, z: -8 }, Math.PI / 2, 3),
			scoutAt(world, { x: -60, z: 8 }, Math.PI / 2, 4)
		];
		run = { ...run, scouts: four };
		let state = MUSIC_MOMENT_IDLE;

		({ run, state } = driveEarth(run, state, 5, STILL, wave2Rules));
		expect(state.active).toBe('earthStealth');

		// Down two Scouts within the triumph window while two stay standing.
		run = kill(kill(run, 1), 2);
		({ run, state } = driveEarth(run, state, 2, STILL, wave2Rules));
		expect(up(run)).toHaveLength(2);
		expect(state.oneshot).toBe('earthTriumph');
		expect(state.active).toBe('earthTriumph');

		// After the one-shot finishes, music returns to the fitting loop.
		state = finishMusicOneshot(state);
		expect(state.active).toBe('earthStealth');
	});

	it('picks danger when lots of powerful Invid are known around the player, and danger wins over battle and one-shots', () => {
		let run = begin();
		let state = MUSIC_MOMENT_IDLE;

		// Transform into battle armour first -> `earthBattle`.
		({ run, state } = driveEarth(run, state, 1, hands({ transform: () => true })));
		expect(state.active).toBe('earthBattle');

		// Place an Enforcer + pink Royal Command Battloid right in front of the player (known threat = 10 >= 8).
		const p = run.drive!;
		const enforcer = enforcerAt(world, { x: p.x + 30, z: p.z }, -Math.PI / 2, 50);
		const royal = royalAt(world, { x: p.x + 35, z: p.z + 10 }, -Math.PI / 2, 51, 12, 'pink');
		// Also seed an active `earthNewWave` one-shot to prove danger cuts through it immediately.
		state = { ...state, oneshot: 'earthNewWave', oneshotSeq: 1, active: 'earthNewWave' };

		({ state } = driveEarth({ ...run, scouts: [enforcer, royal] }, state, 3, STILL));
		expect(state.loop).toBe('earthDanger');
		expect(state.oneshot).toBeNull();
		expect(state.active).toBe('earthDanger');
	});

	it('a battle that begins under wave complete ends it (#4101)', () => {
		const cleared: MusicMomentState = {
			...MUSIC_MOMENT_IDLE,
			loop: 'earthCalm',
			oneshot: 'waveComplete',
			active: 'waveComplete'
		};
		const { state } = driveEarth(begin(), cleared, 1, hands({ transform: () => true }));
		expect(state.active).toBe('earthBattle');
		expect(inBattle(state)).toBe(true);
	});

	it('lets each co-op player hear their own moment from the same Earth world', () => {
		const lullRules = rulesFor('&at=chase&wave=lull');
		const base = startRun(lullRules, { from: 'deck', speed: 0, stages: [] });
		const scouts = [
			enforcerAt(world, { x: 20, z: 0 }, 0, 70),
			royalAt(world, { x: 26, z: 6 }, 0, 71, 10, 'green')
		];
		// Player A is far away unthreatened; Player B is right beside the Enforcer and Royal.
		const runA: Run = { ...placePilot(base, lullRules, { x: 0, y: 0, z: 420 }, 0), scouts };
		const runB: Run = { ...placePilot(base, lullRules, { x: 0, y: 0, z: 0 }, 0), scouts };

		const stepA = stepRun(runA, STILL, lullRules);
		const stepB = stepRun(runB, STILL, lullRules);
		const stateA = stepMusicMoment(MUSIC_MOMENT_IDLE, {
			biome: 'earth',
			run: stepA.run,
			step: stepA,
			rules: lullRules
		});
		const stateB = stepMusicMoment(MUSIC_MOMENT_IDLE, {
			biome: 'earth',
			run: stepB.run,
			step: stepB,
			rules: lullRules
		});

		expect(stateA.active).toBe('earthCalm');
		expect(stateB.active).toBe('earthDanger');
	});
});

describe('Macross City intruder waves and wave complete through stepRun (#3719)', () => {
	it('plays city_music_intruders during waves, biome_wave_complete when a wave ends, and start between waves', () => {
		const search = '?biome=city&cityseed=5';
		const data = cityRulesData(search, { seed: 5, lowPower: false, arrival: true });
		const cityRules = buildCityRules(data, code, {
			sim: citySim(search, 5, { lowPower: false, graze: data.graze })
		});
		let run = startRun(cityRules, { from: 'arrival', speed: 0, stages: [] });
		expect(run.waves?.phase).toBe('fighting');
		let state = MUSIC_MOMENT_IDLE;

		// During wave 1 fighting -> `cityIntruders`.
		let step = stepRun(run, STILL, cityRules);
		run = step.run;
		state = stepMusicMoment(state, { biome: 'city', run, step, rules: cityRules });
		expect(state.loop).toBe('cityIntruders');
		expect(state.active).toBe('cityIntruders');

		// Destroy every foe in wave 1 -> wave clears -> `waveComplete` (once).
		if (run.arrival) run = { ...run, arrival: { ...run.arrival, phase: 'flight' } };
		for (const [k, foe] of allFoes(run).entries()) {
			if (!foe) continue;
			run = applyHit(
				run,
				{ victim: { kind: 'foe', id: idOf(foe, k) }, damage: foe.health.max + 100 },
				cityRules
			).run;
		}
		step = stepRun(run, STILL, cityRules);
		run = step.run;
		state = stepMusicMoment(state, { biome: 'city', run, step, rules: cityRules });
		expect(run.waves?.phase).toBe('quiet');
		expect(state.oneshot).toBe('waveComplete');
		expect(state.active).toBe('waveComplete');

		// After the one-shot finishes, returns to `start` during the quiet between waves.
		state = finishMusicOneshot(state);
		expect(state.active).toBe('start');

		// Advance past quiet + rumble until wave 2 arrives -> `cityIntruders` starts again.
		run = {
			...run,
			waves: { ...run.waves!, phase: 'rumble', phaseMs: cityRules.waves!.rumbleMs - STEP_MS }
		};
		step = stepRun(run, STILL, cityRules);
		run = step.run;
		state = stepMusicMoment(state, { biome: 'city', run, step, rules: cityRules });
		expect(step.waves?.breach).toBe(1);
		expect(run.waves?.phase).toBe('fighting');
		expect(state.active).toBe('cityIntruders');

		// In space (no waves), stays on `start`.
		const { waves: _droppedWaves, ...spaceStep } = step;
		void _droppedWaves;
		const spaceState = stepMusicMoment(MUSIC_MOMENT_IDLE, {
			biome: 'space',
			run: { ...run, waves: null },
			step: spaceStep,
			rules: { ...cityRules, waves: null }
		});
		expect(spaceState.active).toBe('start');
	});
});

describe('resolveMusicPlayback fallback rules (#3719)', () => {
	it('leaves playback silent / unchanged when no folder is picked', () => {
		const none = () => null;
		expect(resolveMusicPlayback({ loop: 'earthBattle', oneshot: null }, none)).toEqual({
			momentId: null,
			url: null,
			loop: true,
			oneshotUnfilled: false
		});
		expect(resolveMusicPlayback({ loop: 'earthBattle', oneshot: 'earthTriumph' }, none)).toEqual({
			momentId: null,
			url: null,
			loop: true,
			oneshotUnfilled: true
		});
	});

	it('falls back to start (or battle for danger) when a moment has no file, and skips unfilled one-shots', () => {
		const urls: Partial<Record<MusicMomentId, string>> = {
			start: 'blob:start',
			earthBattle: 'blob:battle',
			waveComplete: 'blob:wave-complete'
		};
		const urlFor = (id: MusicMomentId) => urls[id] ?? null;

		// Unfilled loop falls back to `start`, so what plays today keeps playing.
		expect(resolveMusicPlayback({ loop: 'earthStealth', oneshot: null }, urlFor)).toEqual({
			momentId: 'start',
			url: 'blob:start',
			loop: true,
			oneshotUnfilled: false
		});

		// Unfilled danger falls back to battle rather than dropping to calm/start.
		expect(resolveMusicPlayback({ loop: 'earthDanger', oneshot: null }, urlFor)).toEqual({
			momentId: 'earthBattle',
			url: 'blob:battle',
			loop: true,
			oneshotUnfilled: false
		});

		// Unfilled one-shot keeps the current continuous song uninterrupted and flags `oneshotUnfilled`.
		expect(resolveMusicPlayback({ loop: 'earthBattle', oneshot: 'earthTriumph' }, urlFor)).toEqual({
			momentId: 'earthBattle',
			url: 'blob:battle',
			loop: true,
			oneshotUnfilled: true
		});

		// Filled one-shot plays non-looping.
		expect(resolveMusicPlayback({ loop: 'earthCalm', oneshot: 'waveComplete' }, urlFor)).toEqual({
			momentId: 'waveComplete',
			url: 'blob:wave-complete',
			loop: false,
			oneshotUnfilled: false
		});
	});

	it('keeps a spotted Scout in stealth without requiring peek when the player is unarmoured', () => {
		const lullRules = rulesFor('&at=chase&wave=lull');
		const base = hidden(startRun(lullRules, { from: 'deck', speed: 0, stages: [] }), {
			x: -20,
			y: 0,
			z: 0
		});
		const spotter = {
			...scoutAt(world, { x: -42, z: 0 }, Math.PI / 2, 99),
			alert: { ...createAlert(), state: 'spotted' as const, sees: true }
		};
		const { state } = driveEarth(
			{ ...base, scouts: [spotter] },
			MUSIC_MOMENT_IDLE,
			5,
			STILL,
			lullRules
		);
		expect(state.active).toBe('earthStealth');
	});
});
