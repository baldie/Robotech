import { describe, expect, it } from 'vitest';
import { stepGuardian } from './guardian/guardian';
import { gunAim } from './guardian/view';
import { createMode } from './guardian/mode';
import { STEP_MS } from './loop';
import { add, scale, sub, length } from './math';
import { NEW_SDF1_LAYOUT } from './mission/breach';
import {
	createMission,
	defaultMissionTuning,
	lookRotation,
	pickMissionStart,
	stepMission
} from './mission/sequencer';
import { buildSpaceRules, spaceRulesData } from './net/rules';
import { createRun, stepRun, type Run, type RunInput, type RunRules } from './run';
import { wreckPieces, wreckPose } from './spaceWreck';

// The wreckage in the run a player flies (#2456): its clock, and the space run's own rules.

const code = { core: { stepGuardian }, view: { gunAim } };
const N = NEW_SDF1_LAYOUT.breach.normal;
const input: RunInput = {
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 1, boost: false })
};
const tuning = { ...defaultMissionTuning, freeFlightSeconds: 60 };
const player = { position: { x: 0, y: 500, z: 9000 }, orientation: { x: 0, y: 0, z: 0, w: 1 } };

describe('the time since the hull blew (#2456)', () => {
	it('is null until it blows, 0 on that step, and counts the sim’s time from there', () => {
		let m = createMission();
		expect(m.openedMs).toBeNull();
		m = stepMission(m, player, STEP_MS, tuning);
		expect(m.openedMs).toBeNull();
		m = stepMission({ ...m, opened: true }, player, STEP_MS, tuning);
		expect(m.openedMs).toBe(0);
		for (let i = 0; i < 60; i++) m = stepMission(m, player, STEP_MS, tuning);
		expect(m.openedMs).toBeCloseTo(1000, 3);
	});

	it('is long past on the way-in start, and just now on the blown one', () => {
		expect(createMission(pickMissionStart('?mission=entry')).openedMs ?? -1).toBeGreaterThan(
			20_000
		);
		expect(createMission(pickMissionStart('?mission=blown')).openedMs).toBe(0);
	});

	it('is cleared by a restart', () => {
		const rules = buildSpaceRules(spaceRulesData('?intro=0'), code);
		let run = createRun(rules, 'title');
		run = { ...run, mission: { ...run.mission, opened: true } };
		for (let i = 0; i < 5; i++) run = stepRun(run, input, rules).run;
		expect(run.mission.openedMs ?? -1).toBeGreaterThan(0);
		const again = createRun(rules, 'deck');
		expect(again.mission.openedMs).toBeNull();
		for (const p of wreckPieces()) expect(wreckPose(p, again.mission.openedMs)).toBeNull();
	});
});

describe('flying into the wreckage (#2456)', () => {
	const entry: RunRules = buildSpaceRules(spaceRulesData('?intro=0&mission=entry'), code);
	/** The solid piece furthest out from the ship: nothing else round it to meet first. */
	const target = () =>
		wreckPieces()
			.filter((p) => p.solid)
			.map((p) => wreckPose(p, 60_000)!.position)
			.sort((a, b) => b.z - a.z)[0];

	/** Flown at the piece from 40 m further out, `form` on. */
	function meet(rules: RunRules, form: 'fighter' | 'battloid') {
		const spot = target();
		expect(spot).toBeDefined();
		const start = createRun(rules, 'deck');
		const from = add(spot!, scale(N, 40));
		const craft = { position: from, orientation: lookRotation(scale(N, -1)), speed: 100 };
		let run: Run = {
			...start,
			craft,
			craftBefore: craft,
			mode: {
				...createMode(),
				form,
				progress: form === 'fighter' ? 0 : 1,
				stand: form === 'fighter' ? 0 : 1
			}
		};
		let contact = false;
		let nearest = Infinity;
		for (let i = 0; i < 120; i++) {
			const step = stepRun(run, input, rules);
			run = step.run;
			contact ||= step.contact !== null;
			nearest = Math.min(nearest, length(sub(run.craft.position, spot!)));
		}
		return { contact, nearest };
	}

	it('hits a large piece as a fighter', () => {
		expect(meet(entry, 'fighter').contact).toBe(true);
	});

	it('never passes through one as a Battloid', () => {
		expect(meet(entry, 'battloid').nearest).toBeGreaterThan(5);
	});
});
