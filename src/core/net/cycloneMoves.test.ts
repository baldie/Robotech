// The four Cyclone moves (#3731: boot drop #3585, brake slide #3587, wheelie #3235/#3378,
// skid into armour #3372) standard together on Earth, with individual `?*=off` kill switches
// and Macross City unchanged.
import { describe, expect, it } from 'vitest';
import { citySim } from '../city/simCity';
import {
	BOOT_DROP,
	BRAKE_SLIDE,
	ARM_BLADE,
	DRIVE,
	pickBootDrop,
	pickBrakeSlide,
	pickSkid,
	pickWheelie,
	SKID,
	THROWN,
	standsArmoured,
	WHEELIE
} from '../drive';
import { CHANGE, riding, rulesOf, speedOf, steps, STILL } from '../earth/armourSkid.checks';
import { slideHands } from '../earth/brakeSlide.checks';
import { scoutAt, scoutUp } from '../earth/scout';
import { townOf } from '../earth/scout.checks';
import { EXPERIMENTS } from '../experiments';
import * as onFoot from '../onfoot';
import { code, hands } from '../players/hands.checks';
import { stepRun, type Run, type RunInput } from '../run';
import { buildCityRules } from './cityRules';
import { cityRulesData } from './index';

const SEED = 5;
const EAST = Math.PI / 2;
const PULL = hands({ foot: () => ({ ...onFoot.STAND_STILL, forward: -1, gas: true }) });
const WHEELIE_CHANGE = hands({
	foot: () => ({ ...onFoot.STAND_STILL, gas: true }),
	transform: () => true
});

function macrossRules() {
	const search = `?biome=city&cityseed=${SEED}`;
	const data = cityRulesData(search, { seed: SEED, lowPower: false, arrival: false });
	return buildCityRules(data, code, {
		sim: citySim(search, SEED, { lowPower: false, graze: data.graze })
	});
}

describe('the four Cyclone moves standard on Earth (#3731)', () => {
	it('turns all four on by default on Earth, leaves them off Experimental, honours ?*=off, and leaves Macross City unchanged', () => {
		for (const param of ['bootdrop', 'brakeslide', 'wheelie', 'skid'])
			expect(
				EXPERIMENTS.find((e) => e.param === param),
				param
			).toBeUndefined();

		expect(['?bootdrop=on', '', '?bootdrop=off'].map(pickBootDrop)).toEqual([true, true, false]);
		expect(['?brakeslide=on', '', '?brakeslide=off'].map(pickBrakeSlide)).toEqual([
			true,
			true,
			false
		]);
		expect(['?wheelie=on', '', '?wheelie=off'].map(pickWheelie)).toEqual([true, true, false]);
		expect(['?skid=on', '', '?skid=off'].map(pickSkid)).toEqual([true, true, false]);

		const standard = {
			...DRIVE,
			wheelie: WHEELIE,
			skid: SKID,
			bootDrop: BOOT_DROP,
			slide: BRAKE_SLIDE,
			thrown: THROWN,
			blade: ARM_BLADE
		};
		expect(rulesOf(SEED, '').drive!.tuning).toEqual(standard);

		expect(rulesOf(SEED, '&wheelie=off').drive!.tuning).toEqual({
			...DRIVE,
			skid: SKID,
			bootDrop: BOOT_DROP,
			slide: BRAKE_SLIDE,
			thrown: THROWN,
			blade: ARM_BLADE
		});
		expect(rulesOf(SEED, '&skid=off').drive!.tuning).toEqual({
			...DRIVE,
			wheelie: WHEELIE,
			bootDrop: BOOT_DROP,
			slide: BRAKE_SLIDE,
			thrown: THROWN,
			blade: ARM_BLADE
		});
		expect(rulesOf(SEED, '&bootdrop=off').drive!.tuning).toEqual({
			...DRIVE,
			wheelie: WHEELIE,
			skid: SKID,
			slide: BRAKE_SLIDE,
			thrown: THROWN,
			blade: ARM_BLADE
		});
		expect(rulesOf(SEED, '&brakeslide=off').drive!.tuning).toEqual({
			...DRIVE,
			wheelie: WHEELIE,
			skid: SKID,
			bootDrop: BOOT_DROP,
			thrown: THROWN,
			blade: ARM_BLADE
		});
		expect(
			rulesOf(SEED, '&wheelie=off&skid=off&bootdrop=off&brakeslide=off&thrown=off').drive!.tuning
		).toEqual({ ...DRIVE, blade: ARM_BLADE });

		expect(macrossRules().drive!.tuning).toBe(DRIVE);
	});

	it('runs brake slide, skid into armour, wheelie launch and boot drop together on plain Earth', () => {
		const rules = rulesOf(SEED, '');
		const { world } = townOf(SEED);

		// 1. Brake slide at speed on the open flat past the town's edge (no switches at all).
		const start = riding(rules, 240, 0, EAST, 34);
		const slidSteps = steps(start, [[60, slideHands()]], rules);
		expect(slidSteps.some((s) => s.run.drive?.slide)).toBe(true);
		const afterSlide = slidSteps.at(-1)!.run;
		expect(afterSlide.drive!.heading - EAST).toBeCloseTo(Math.PI, 1);

		// 2. Accelerate back up and press Transform with wheels down -> skids into armour on its boots.
		const fast = {
			...afterSlide,
			drive: { ...afterSlide.drive!, x: 240, z: 0, heading: EAST, vx: 34, vz: 0 },
			foot: { ...afterSlide.foot!, yaw: EAST, facing: EAST, pitch: 0 }
		};
		const skidSteps = steps(
			fast,
			[
				[1, CHANGE],
				[100, STILL]
			],
			rules
		);
		expect(skidSteps.some((s) => s.drive?.step?.skid)).toBe(true);
		const afterSkid = skidSteps.at(-1)!.run;
		expect(standsArmoured(afterSkid.drive)).toBe(true);
		expect(speedOf(afterSkid)).toBeLessThan(0.1);

		// Fold back to motorcycle so we can pull a wheelie.
		const bikeAgain = steps(
			afterSkid,
			[
				[1, CHANGE],
				[60, STILL]
			],
			rules
		).at(-1)!.run;
		expect(standsArmoured(bikeAgain.drive)).toBe(false);

		// 3. Wheelie up, then Transform with the front wheel up -> launches high into armour (not a skid).
		const rolling: Run = {
			...bikeAgain,
			drive: { ...bikeAgain.drive!, x: 240, z: 0, heading: EAST, vx: 25, vz: 0 },
			foot: { ...bikeAgain.foot!, yaw: EAST, facing: EAST, pitch: 0 }
		};
		const up = steps(rolling, [[45, PULL]], rules).at(-1)!.run;
		expect(up.drive!.wheelie ?? 0).toBeGreaterThan(WHEELIE.front.low);

		const launched = stepRun(up, WHEELIE_CHANGE, rules);
		expect(launched.armour).toMatchObject({ change: 'up', jumped: true });
		expect(launched.run.drive!.air).toBe(true);
		expect(launched.run.drive!.armour).not.toHaveProperty('skid');

		// Follow the launch to its apex, then place two Scouts where the boots will come down.
		let cur = launched.run;
		let top = cur.drive!.y;
		for (let t = 0; t < 120 && cur.drive!.vy > 0; t++) {
			cur = stepRun(cur, STILL, rules).run;
			top = Math.max(top, cur.drive!.y);
		}
		expect(top).toBeGreaterThan(15.5);

		// Predict landing x while descending, or stop horizontal drift cleanly by placing Scouts under the landing.
		let probe = cur;
		for (let t = 0; t < 180; t++) {
			const s = stepRun(probe, STILL, rules);
			probe = s.run;
			if (s.armour?.landed) break;
		}
		const landAt = { x: probe.drive!.x, z: probe.drive!.z };
		const under = scoutAt(world, landAt, -EAST, 1);
		const beside = scoutAt(world, { x: landAt.x + 3.6, z: landAt.z }, -EAST, 2);

		// 4. Boot drop crushes the Scout directly under the boots and knocks back its neighbour.
		const dropSteps = steps(
			{ ...cur, scouts: [under, beside] },
			[[120, STILL] as [number, RunInput]],
			rules
		);
		const landTick = dropSteps.findIndex((s) => s.armour?.landed);
		expect(landTick).toBeGreaterThan(0);
		const rightAfter = dropSteps[landTick]!.run.scouts!;
		expect(scoutUp(rightAfter[0]!)).toBe(false);
		expect(scoutUp(rightAfter[1]!)).toBe(true);
		expect(rightAfter[1]!.health.left).toBe(beside.health.max);
		expect(rightAfter[1]!.knocked).toBeDefined();
		const thrown = dropSteps[landTick + 20]!.run.scouts![1]!;
		expect(thrown.position.x - rightAfter[1]!.position.x).toBeGreaterThan(1);
	});
});
