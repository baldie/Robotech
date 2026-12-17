/**
 * The hangar is sealed (#1771, Scout's calls): nothing of the shared world
 * reaches into it. A building that falls over the hall or the shaft kills
 * nobody below, single player included (`buildingDownAt`, core/worldStep),
 * while a pilot on the street over the hall dies under it as ever (#454).
 */
import { describe, expect, it } from 'vitest';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import type { InputIntent } from '../input/intent';
import * as onFoot from '../onfoot';
import { cityRulesData, type GuardianCode } from '../net';
import { buildCityRules } from '../net/cityRules';
import { createLatch, latch, replayInput, sampleInput } from '../net/input';
import { startRun } from '../net/start';
import { stepReads, stepRun, type Run, type RunInput, type RunRules } from '../run';
import { buildingDownAt, type FallenBox } from '../worldStep';
import { placeAt, SOLO_PILOT } from './place';

const code: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };
const rules: RunRules = buildCityRules(
	cityRulesData('?cityseed=5&unhangar=on', { seed: 5, lowPower: false, arrival: true }),
	code
);
const h = rules.spacy!.hangars[0]!;
const level: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false };

function step(run: Run, act: { exit?: boolean; tap?: boolean } = {}, tick = 0): Run {
	const device: RunInput = {
		launch: () => false,
		intent: () => level,
		exit: () => !!act.exit,
		exitTap: () => !!act.tap,
		foot: () => onFoot.STAND_STILL
	};
	const record = sampleInput(device, tick, stepReads(run, rules));
	const held = createLatch();
	latch(held, record);
	return stepRun(run, replayInput(held, record), rules).run;
}

function play(run: Run, n: number): Run {
	for (let i = 0; i < n; i++) run = step(run, {}, i);
	return run;
}

/** The pilot out on the hall's floor, the machine parked on the lowered deck. */
function outInHall(): Run {
	let run = startRun(rules, { from: 'chase', speed: 150, stages: [{ kind: 'lift', deck: 1 }] });
	run = play({ ...run, lead: null }, 60);
	run = step(step(run, { exit: true }), { tap: true });
	return play(run, 5);
}

/** A building's box over the whole hall and its shaft, roof high over the street. */
const overAll: FallenBox = {
	x0: Math.min(h.hall.x0, h.pad.x0) - 1,
	x1: Math.max(h.hall.x1, h.pad.x1) + 1,
	z0: Math.min(h.hall.z0, h.pad.z0) - 1,
	z1: Math.max(h.hall.z1, h.pad.z1) + 1,
	top: h.ground + 60
};

describe('the hangar is sealed from the shared world (#1771)', () => {
	it('a building falling over the hall kills nobody on its floor; one on the street still dies', () => {
		expect(rules.death).toBeTruthy();
		const hall = outInHall();
		expect(hall.foot).not.toBeNull();
		expect(hall.death.mia).toBeNull();
		expect(hall.places?.[SOLO_PILOT]?.kind).toBe('hangar');
		// The same box, the pilot stood on the street over the hall: killed (#454).
		const over = { x: (h.hall.x0 + h.hall.x1) / 2, y: h.ground, z: (h.hall.z0 + h.hall.z1) / 2 };
		expect(placeAt(rules.places!, over).kind).not.toBe('hangar');
		const onStreet: Run = { ...hall, foot: { ...hall.foot!, position: over } };
		expect(buildingDownAt(onStreet, rules, h.building, overAll).death.mia).not.toBeNull();
		// Below, in the hall: nobody dies.
		expect(buildingDownAt(hall, rules, h.building, overAll).death.mia).toBeNull();
	});

	it('nor anyone in the shaft under the street, the deck partway down', () => {
		const hall = outInHall();
		const shaft = {
			x: (h.pad.x0 + h.pad.x1) / 2,
			y: (h.ground + h.floor) / 2,
			z: (h.pad.z0 + h.pad.z1) / 2
		};
		const run: Run = {
			...hall,
			foot: { ...hall.foot!, position: shaft },
			spacy: { ...hall.spacy!, deck: 0.5, ride: 'down' }
		};
		expect(buildingDownAt(run, rules, h.building, overAll).death.mia).toBeNull();
	});
});
