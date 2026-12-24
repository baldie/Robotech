/**
 * The way into the SDF-1 in every form (#2877), under the shipped space rules
 * and the real hull: whichever form comes up to the open breach, and however
 * it is turned as it closes on it, the entry cutscene starts, plays once and
 * ends inside.
 */
import { describe, expect, it } from 'vitest';
import * as onFoot from '../onfoot';
import { stepGuardian } from '../guardian/guardian';
import { createMode, type Form } from '../guardian/mode';
import { gunAim } from '../guardian/view';
import { STEP_MS } from '../loop';
import { add, dot, length, rotateVector, scale, sub } from '../math';
import { buildSpaceRules, spaceRulesData } from '../net/rules';
import { startRun } from '../net/start';
import { stepRun, type Run, type RunInput } from '../run';
import { NEW_SDF1_LAYOUT } from './breach';
import { DOORS_HOLD_MS, DOORS_MS } from './doors';
import { createMission, lookRotation } from './sequencer';

const { breach } = NEW_SDF1_LAYOUT;
// The chase just over: the hole open, the intruder gone in.
const rules = buildSpaceRules(spaceRulesData('?intro=0&mission=entry'), {
	core: { stepGuardian },
	view: { gunAim },
	foot: onFoot
});

/** `out` metres off the breach, the nose `turned` degrees off straight in. */
function placed(form: Form, out: number, turned: number, across = 0, walking = 0): Run {
	const start = startRun(rules, { from: 'title', speed: 0, stages: [] });
	const a = (turned * Math.PI) / 180;
	const craft = {
		position: add(add(breach.center, scale(breach.normal, out)), { x: across, y: 0, z: 0 }),
		orientation: lookRotation({ x: Math.sin(a), y: 0, z: -Math.cos(a) }),
		speed: form === 'fighter' ? 120 : walking
	};
	// Already moving at that speed, so taking it is no change of pace.
	const nose = rotateVector(craft.orientation, { x: 0, y: 0, z: 1 });
	const back = scale(nose, (-craft.speed * STEP_MS) / 1000);
	const craftBefore = { ...craft, position: add(craft.position, back) };
	const mode = {
		...createMode(),
		form,
		progress: form === 'fighter' ? 0 : 1,
		stand: form === 'battloid' ? 1 : 0
	};
	return { ...start, craft, craftBefore, mode };
}

/** The stick held (`drive` forward, `strafe` sideways) until the run is over, or `seconds` pass. */
function approach(start: Run, drive: number, strafe: number, seconds = 20) {
	const input: RunInput = {
		launch: () => false,
		intent: () => ({
			pitch: start.mode!.form === 'fighter' ? 0 : -drive,
			yaw: 0,
			roll: 0,
			throttle: 0.5,
			boost: false,
			ground: { turn: 0, strafe }
		})
	};
	let run = start;
	let taken = 0;
	let ended = 0;
	let turn = 0;
	let jump = 0;
	for (let i = 0; i < (seconds * 1000) / STEP_MS; i++) {
		const step = stepRun(run, input, rules);
		if (!run.autopilot && step.run.autopilot) taken++;
		if (run.mission.phase !== 'ended' && step.run.mission.phase === 'ended') ended++;
		if (step.run.autopilot) {
			const nose = (r: Run) => rotateVector(r.craft.orientation, { x: 0, y: 0, z: 1 });
			turn = Math.max(turn, Math.acos(Math.min(1, dot(nose(run), nose(step.run)))));
			const moved = (r: Run) => sub(r.craft.position, r.craftBefore.position);
			jump = Math.max(jump, length(sub(moved(step.run), moved(run))) / (STEP_MS / 1000));
		}
		run = step.run;
		if (run.mission.phase === 'ended' && run.mission.phaseMs > DOORS_MS + DOORS_HOLD_MS) break;
	}
	const depth = -dot(sub(run.craft.position, breach.center), breach.normal);
	return { run, taken, ended, depth, turn, jump };
}

/** The most the nose may turn in one step, radians, and the velocity change in one step, m/s. */
const MAX_TURN = 0.13;
const MAX_JUMP = 40;

const FORMS = ['fighter', 'guardian', 'battloid'] as const;
const MACHINES = ['guardian', 'battloid'] as const;

describe('the entry cutscene in every form (#2877)', () => {
	function goesIn(got: ReturnType<typeof approach>) {
		expect(got.taken).toBe(1);
		expect(got.ended).toBe(1);
		// On into the ship behind the doors, a Fighter again.
		expect(got.depth).toBeGreaterThan(20);
		// No snap of the nose, no lurch of the craft, as it is taken or on the way.
		expect(got.turn).toBeLessThan(MAX_TURN);
		expect(got.jump).toBeLessThan(MAX_JUMP);
		expect(got.run.mode).toMatchObject({ form: 'fighter', progress: 0, stand: 0 });
	}

	for (const form of FORMS)
		for (const out of [400, 100, 30])
			it(`takes a ${form} flown straight at it from ${out} m`, () => {
				goesIn(approach(placed(form, out, 0), 1, 0));
			});

	for (const form of MACHINES) {
		for (const out of [400, 100, 30])
			it(`takes a ${form} closing with its nose 70 degrees off, from ${out} m`, () => {
				goesIn(approach(placed(form, out, 70), 1, 0));
			});

		it(`takes a ${form} sidling in, its side to the opening`, () => {
			goesIn(approach(placed(form, 200, 90), 0, 1));
		});

		it(`takes a ${form} backing in`, () => {
			goesIn(approach(placed(form, 100, 180), -1, 0));
		});
	}

	for (const form of MACHINES) {
		it(`leaves a ${form} drawing away its controls and its form, nose in or out`, () => {
			for (const [turned, drive] of [
				[0, -1],
				[180, 1]
			] as const) {
				const got = approach(placed(form, 200, turned, 0, 5 * drive), drive, 0, 5);
				expect(got.taken).toBe(0);
				expect(got.run.mode?.form).toBe(form);
			}
		});

		it(`takes a ${form} holding still only if it faces the opening`, () => {
			expect(approach(placed(form, 200, 0), 0, 0, 1).taken).toBe(1);
			const away = approach(placed(form, 200, 180), 0, 0, 5);
			expect(away.taken).toBe(0);
			expect(away.run.mode?.form).toBe(form);
		});

		it(`carries a ${form} that crosses wide of the cone on inside`, () => {
			for (const got of [
				approach(placed(form, 20, 0, 40), 1, 0),
				approach(placed(form, 20, 90, 40), 0, 1)
			]) {
				expect(got).toMatchObject({ taken: 1, ended: 1 });
				// A Battloid's legs may still be folding here, behind the shut doors.
				expect(got.run.mode?.form).toBe('fighter');
				expect(got.depth).toBeGreaterThan(20);
				expect(got.turn).toBeLessThan(MAX_TURN);
			}
		});

		it(`leaves a ${form} alone while the breach is shut`, () => {
			const got = approach({ ...placed(form, 200, 0), mission: createMission() }, 0, 0, 1);
			expect(got.taken).toBe(0);
			expect(got.run.mode?.form).toBe(form);
		});
	}
});
