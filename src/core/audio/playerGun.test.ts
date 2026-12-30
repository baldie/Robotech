/**
 * Gun pod sound gating (#3758): the continuous firing loop must stay silent
 * whenever core holds or silences the gun (raid cutscene, Destroid cutscene,
 * window-doll cutscene, biome card, Victory stamp, End run, MIA collapse shot,
 * Battloid hands full carrying/grappling, or empty/locked charge), while
 * `gunPodArmed` stays true during cutscenes so the Fire button and gamepad
 * trigger are not dropped.
 */
import { describe, expect, it } from 'vitest';
import { wallBreach } from '../arrival/wall';
import { BEACON, type Beacon, type Strike } from '../beacon/beacon';
import { DESTROID_CUT, withCut } from '../beacon/cutscene';
import { startCard } from '../biomeCard/card';
import { CITY, cityLayout } from '../city/layout';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { box } from '../collision/proxy';
import { createArcadeModel } from '../flight/arcade';
import { defaultGravity } from '../flight/gravity';
import { defaultTuning } from '../flight/model';
import { defaultGuardianTuning, stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import { startWindowCut } from '../guardian/windowCut';
import { fighterAim } from '../gun/gun';
import type { Lead } from '../guide/lead';
import { roamRules, roamWorld } from '../guide/roam';
import { boulevardZ, leadRoute } from '../guide/route';
import type { InputIntent } from '../input/intent';
import { METERS } from '../meters/meters';
import { defaultMissionTuning } from '../mission/sequencer';
import { createPilot } from '../onfoot/pilot';
import { SOLO_PILOT } from '../place/place';
import { createRun, stepRun, type Run, type RunInput, type RunRules } from '../run';
import { raidCut, raidWatching } from '../waves/raid';
import { WAVES } from '../waves/waves';
import { cityWorld } from '../world/city';
import { gunPodArmed, gunPodSoundOn } from './playerGun';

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
		meters: METERS,
		missiles: true,
		waves: WAVES,
		raid: { hall: CITY, seed: () => 11 },
		...over
	};
}

const level: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0.6, boost: false };
const idle: RunInput = { launch: () => false, intent: () => level };
const firingInput = (over: Partial<RunInput> = {}): RunInput => ({
	launch: () => false,
	intent: () => level,
	fire: () => true,
	...over
});
const down = (lead: Lead): Lead => ({ ...lead, health: { ...lead.health, left: 0 } });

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

/** Transforms a city run into `form` using real player presses until its gun is ready. */
function inForm(rules: RunRules, form: 'fighter' | 'guardian' | 'battloid'): Run {
	let run = createRun(rules, 'chase', 150);
	if (form === 'fighter') return run;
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
	if (form === 'guardian') return run;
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

describe('gun pod sound gate (#3758)', () => {
	it.each(['guardian', 'battloid', 'fighter'] as const)(
		'silences the gun pod through a raid cutscene in %s while keeping controls armed',
		(form) => {
			const rules = cityRules();
			let run = inForm(rules, form);

			// Before the cutscene: holding Fire fires rounds and plays the gun sound.
			const armedBefore = gunPodArmed(run, rules, true);
			expect(armedBefore).toBe(true);
			expect(gunPodSoundOn(run, rules, { armed: armedBefore, firing: true })).toBe(true);
			const preShot = stepRun(run, firingInput(), rules);
			expect(preShot.gun?.shots.length).toBeGreaterThan(0);
			run = preShot.run;

			// Clear wave 1 and advance into wave 2's raid cutscene with a fresh gun meter.
			run = { ...run, lead: down(run.lead!) };
			run = until(run, rules, (now) => !!now.raid?.scene);
			expect(raidCut(run.raid, rules)).toBe(true);
			run = { ...run, meters: { ...run.meters!, gun: { level: 10, max: 10 }, gunLocked: false } };

			// Hold Fire across the entire raid cutscene: 0 rounds fire, no heat drains,
			// controls stay armed (Fire button is not dropped), and the sound stays off.
			const firedAtStart = run.gun!.fired;
			const chargeAtStart = run.meters!.gun.level;
			let cutSteps = 0;
			while (run.raid?.scene && cutSteps < 60 * 25) {
				const armed = gunPodArmed(run, rules, true);
				expect(armed).toBe(true);
				expect(gunPodSoundOn(run, rules, { armed, firing: true, audioEnded: false })).toBe(false);
				const step = stepRun(run, firingInput(), rules);
				expect(step.gun).toBeUndefined();
				run = step.run;
				cutSteps++;
			}
			expect(cutSteps).toBeGreaterThan(60);
			expect(run.gun!.fired).toBe(firedAtStart);
			expect(run.meters!.gun.level).toBe(chargeAtStart);

			// Once the cutscene ends with Fire still held: rounds and sound resume together.
			const armedAfter = gunPodArmed(run, rules, true);
			expect(armedAfter).toBe(true);
			expect(gunPodSoundOn(run, rules, { armed: armedAfter, firing: true })).toBe(true);
			const postShot = stepRun(run, firingInput(), rules);
			expect(postShot.gun?.shots.length).toBeGreaterThan(0);
		}
	);

	it('keeps sounding during a co-op wave arrival (cutScenes: false) because the player keeps firing', () => {
		const rules = cityRules({ cutScenes: false });
		let run = inForm(rules, 'guardian');
		run = { ...run, lead: down(run.lead!) };
		run = until(run, rules, (now) => !!now.raid?.scene);
		expect(raidWatching(run.raid)).toBe(true);
		expect(raidCut(run.raid, rules)).toBe(false);

		const armed = gunPodArmed(run, rules, true);
		expect(armed).toBe(true);
		expect(gunPodSoundOn(run, rules, { armed, firing: true, audioEnded: false })).toBe(true);
		const step = stepRun(run, firingInput(), rules);
		expect(step.gun?.shots.length).toBeGreaterThan(0);
	});

	it('silences the gun pod during the Destroid cutscene while keeping controls armed', () => {
		const at = { x: 0, y: 0, z: 0 };
		const rules = cityRules({
			beacon: {
				site: { building: 0, at, yaw: 0 },
				roofs: [],
				post: () => ({ from: at, post: at }),
				tuning: BEACON,
				cut: {
					hatch: () => ({ at, yaw: 0 }),
					tuning: DESTROID_CUT
				}
			}
		});
		let run = inForm(rules, 'guardian');
		const strike: Strike = {
			from: at,
			post: at,
			outAt: run.clock,
			fireAt: run.clock + 1000,
			rounds: [],
			landed: 0,
			backAt: null
		};
		const planted: Beacon = withCut(
			{
				phase: 'planted',
				planted: { at, building: 0, clock: run.clock - DESTROID_CUT.leadMs },
				strike,
				marked: []
			},
			{ at, yaw: 0 }
		);
		run = { ...run, beacon: planted };

		const armed = gunPodArmed(run, rules, true);
		expect(armed).toBe(true);
		expect(gunPodSoundOn(run, rules, { armed, firing: true, audioEnded: false })).toBe(false);
		const step = stepRun(run, firingInput(), rules);
		expect(step.gun).toBeUndefined();
	});

	it('silences the gun pod under window-doll cutscene, biome card, Victory stamp, End run, and MIA collapse shot', () => {
		const rules = cityRules();
		const base = inForm(rules, 'battloid');

		// Window-doll punch-in cutscene.
		const inWindow: Run = {
			...base,
			windowCut: startWindowCut(
				{
					id: '0.1',
					kind: 'crystal',
					building: 0,
					floor: 1,
					x: 0,
					y: 10,
					z: 0,
					eye: { x: 0, y: 12, z: -2 },
					window: { pane: '0:0', x: 0, y: 11, z: 0, out: [0, 1], width: 2, height: 2 }
				},
				base.clock
			)
		};
		expect(gunPodSoundOn(inWindow, rules, { armed: true, firing: true })).toBe(false);

		// Biome card holding the run.
		const inCard: Run = { ...base, card: startCard('arrival') };
		expect(gunPodSoundOn(inCard, rules, { armed: true, firing: true })).toBe(false);
		expect(stepRun(inCard, firingInput(), rules).held).toBe('card');

		// Victory pre-stamp: still live and firing.
		const preStamp: Run = {
			...base,
			waves: { index: 2, phase: 'won', phaseMs: WAVES.victoryMs - 200, escorts: [] }
		};
		expect(gunPodSoundOn(preStamp, rules, { armed: true, firing: true })).toBe(true);

		// Victory stamp down: world frozen, sound off even without audioEnded.
		const stamped: Run = {
			...base,
			waves: { index: 2, phase: 'won', phaseMs: WAVES.victoryMs, escorts: [] }
		};
		expect(gunPodSoundOn(stamped, rules, { armed: true, firing: true })).toBe(false);
		expect(stepRun(stamped, firingInput(), rules).gun).toBeUndefined();

		// End run in endless.
		const quit: Run = {
			...base,
			waves: { index: 3, phase: 'fighting', phaseMs: 0, escorts: [], quit: true, over: 'quit' }
		};
		expect(gunPodSoundOn(quit, rules, { armed: true, firing: true })).toBe(false);

		// MIA during a building-collapse shot (live/armed still true while down === null).
		const collapseMia: Run = {
			...base,
			death: {
				...base.death,
				mia: { atMs: base.clock, afoot: false, at: base.craft.position, from: null, building: 0 }
			}
		};
		expect(gunPodArmed(collapseMia, rules, true)).toBe(true);
		expect(gunPodSoundOn(collapseMia, rules, { armed: true, firing: true })).toBe(false);
		expect(stepRun(collapseMia, firingInput(), rules).gun).toBeUndefined();
	});

	it('silences the gun pod when Battloid hands are full (carrying a car or gripping a foe) or charge is spent', () => {
		const rules = cityRules();
		const battloid = inForm(rules, 'battloid');

		const carrying: Run = {
			...battloid,
			mode: {
				...battloid.mode!,
				carry: { car: 0, ms: 400, armed: false, from: { x: 0, y: 0, z: 0, heading: 0 } }
			}
		};
		expect(gunPodArmed(carrying, rules, true)).toBe(true);
		expect(gunPodSoundOn(carrying, rules, { armed: true, firing: true })).toBe(false);
		expect(stepRun(carrying, firingInput(), rules).gun?.shots).toEqual([]);

		const gripping: Run = {
			...battloid,
			mode: { ...battloid.mode!, grip: { foe: 1, ms: 100, presses: 0, need: 6, fill: 0 } }
		};
		expect(gunPodArmed(gripping, rules, true)).toBe(true);
		expect(gunPodSoundOn(gripping, rules, { armed: true, firing: true })).toBe(false);
		expect(stepRun(gripping, firingInput(), rules).gun?.shots).toEqual([]);

		// Overheated (default locks) and empty charge under ?overheat=old.
		const locked: Run = { ...battloid, meters: { ...battloid.meters!, gunLocked: true } };
		expect(gunPodSoundOn(locked, rules, { armed: true, firing: true })).toBe(false);

		const oldOverheatRules = cityRules({
			meters: { ...METERS, gun: { ...METERS.gun, locks: false } }
		});
		const emptyOld: Run = {
			...battloid,
			meters: { ...battloid.meters!, gun: { level: 0, max: 10 }, gunLocked: false }
		};
		expect(gunPodSoundOn(emptyOld, oldOverheatRules, { armed: true, firing: true })).toBe(false);
	});

	it.each([
		['grace', false],
		['trapped', true],
		['recovering', true]
	] as const)('follows core through the hallucination spell: %s (#3713)', (phase, quiet) => {
		const rules = cityRules();
		const run: Run = {
			...inForm(rules, 'guardian'),
			hallucination: {
				phase,
				elapsedMs: 100,
				depth: phase === 'grace' ? 0 : 0.5,
				recoveryMs: phase === 'recovering' ? 5000 : 0,
				visual: 0,
				impairment: 0
			}
		};
		const armed = gunPodArmed(run, rules, true);
		expect(armed).toBe(!quiet);
		expect(gunPodSoundOn(run, rules, { armed, firing: true })).toBe(!quiet);
		expect((stepRun(run, firingInput(), rules).gun?.shots.length ?? 0) === 0).toBe(quiet);
	});

	it('respects on-foot, hangar, paused, and space mode gates', () => {
		const rules = cityRules();
		const guardian = inForm(rules, 'guardian');

		// Paused (live = false) disarms controls and silences the gun.
		expect(gunPodArmed(guardian, rules, false)).toBe(false);
		expect(gunPodSoundOn(guardian, rules, { armed: false, firing: true })).toBe(false);

		// On foot: mode has no Veritech gun pod.
		const onFoot: Run = { ...guardian, foot: createPilot({ x: 0, y: 0, z: 0 }, 0) };
		expect(gunPodArmed(onFoot, rules, true)).toBe(false);

		// Inside a hangar: place disallows shooting.
		const inHangar: Run = {
			...guardian,
			places: { [SOLO_PILOT]: { kind: 'hangar', building: 0, latched: true } }
		};
		expect(gunPodArmed(inHangar, rules, true)).toBe(false);

		// Space mode: Fighter gun fires in free flight, stays silent under biome card or portal end.
		const spaceRules: RunRules = {
			fly: createArcadeModel(defaultTuning),
			hull: { sealed: passThrough, open: passThrough },
			flight: { ...defaultTuning },
			graze: { ...defaultGrazeTuning },
			mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
			intro: null,
			gravity: null,
			guardian: null,
			spaceGun: fighterAim,
			missiles: true,
			waves: null
		};
		const inSpace = createRun(spaceRules, 'chase', 150);
		const armedSpace = gunPodArmed(inSpace, spaceRules, true);
		expect(armedSpace).toBe(true);
		expect(gunPodSoundOn(inSpace, spaceRules, { armed: armedSpace, firing: true })).toBe(true);
		expect(
			gunPodSoundOn({ ...inSpace, card: startCard('start') }, spaceRules, {
				armed: armedSpace,
				firing: true
			})
		).toBe(false);
		expect(
			gunPodSoundOn({ ...inSpace, mission: { ...inSpace.mission, phase: 'ended' } }, spaceRules, {
				armed: armedSpace,
				firing: true
			})
		).toBe(false);
	});
});
