// Looking round in the Cyclone's armour is looking round on foot (#3395): the
// same hands through `stepRun`, and each way of getting about left as it was found.
import { describe, expect, it } from 'vitest';
import { citySim } from '../city/simCity';
import { ARMOUR, inArmour, standsArmoured } from '../drive/armour';
import { cityRulesData } from '../net';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import * as onFoot from '../onfoot';
import { placePilot } from '../onfoot/placePilot';
import { code, hands, use } from '../players/stepWorld.checks';
import { stepRun, type Run, type RunInput } from '../run';

const SEARCH = '?biome=earth&cityseed=5&saddlegun=off';
const data = cityRulesData(SEARCH, { seed: 5, lowPower: false, arrival: false });
const rules = buildCityRules(data, code, {
	sim: citySim(SEARCH, 5, { lowPower: false, graze: data.graze })
});
const STILL = hands();
const change = hands({ transform: () => true });
const asks = (more: Partial<onFoot.FootIntent>) =>
	hands({ foot: () => ({ ...onFoot.STAND_STILL, ...more }) });
const RADAR = asks({ radar: true });
const after = (run: Run, ticks: number, input: RunInput): Run => {
	for (let t = 0; t < ticks; t++) run = stepRun({ ...run, scouts: [] }, input, rules).run;
	return run;
};
const CHANGE = Math.ceil(ARMOUR.changeMs / (1000 / 60)) + 2;

/** On foot beside the Cyclone a run starts with, its tank full. */
function afoot(): Run {
	const run = startRun(rules, { from: 'deck', speed: 0, stages: [] });
	const left = run.cars![0]!;
	return {
		...placePilot(run, rules, { x: left.x, y: 0, z: left.z - 0.9 }, 0),
		tank: { level: 10, max: 10 },
		scouts: []
	};
}
const riding = () => {
	const run = after(afoot(), 1, use);
	expect(run.drive?.cls).toBe('cyclone');
	return run;
};
const armoured = () => {
	const run = after(after(riding(), 1, change), CHANGE, STILL);
	expect(standsArmoured(run.drive)).toBe(true);
	return run;
};
const facing = (run: Run, yaw: number): Run => ({
	...run,
	foot: { ...run.foot!, yaw, facing: yaw, pitch: 0 }
});

describe('looking round in armour (#3395)', () => {
	it.each([
		['standing', {}],
		['running', { forward: 1 }],
		['sprinting', { forward: 1, sprint: true }],
		['side-stepping', { right: 1 }]
	])('turns and tilts by as much as on foot, %s', (_, going) => {
		let [foot, suit] = [facing(afoot(), 1.5), facing(armoured(), 1.5)];
		// Round to the right, and up to the end of it; then back, and down to the end.
		for (const [turn, tilt] of [
			[0.021, 0.03],
			[-0.034, -0.05]
		])
			for (let t = 0; t < 70; t++) {
				const input = asks({ ...going, turn: turn!, tilt: tilt! });
				[foot, suit] = [after(foot, 1, input), after(suit, 1, input)];
				expect(suit.foot!.yaw).toBeCloseTo(foot.foot!.yaw, 9);
				expect(suit.foot!.pitch).toBeCloseTo(foot.foot!.pitch, 9);
			}
		expect(suit.foot!.pitch).toBe(onFoot.PILOT.pitchMin);
		expect(standsArmoured(suit.drive)).toBe(true);
	});

	it('keeps the look through the change, there and back, and off the bike', () => {
		let run = after(riding(), 1, asks({ turn: 0.9, tilt: 0.3 }));
		const { yaw, pitch } = run.foot!;
		const kept = (what: string) => {
			expect(run.foot!.yaw, what).toBeCloseTo(yaw, 6);
			expect(run.foot!.pitch, what).toBeCloseTo(pitch, 6);
		};
		run = after(after(run, 1, change), CHANGE, STILL);
		expect(standsArmoured(run.drive)).toBe(true);
		kept('in armour');
		run = after(after(run, 1, change), CHANGE, STILL);
		expect(inArmour(run.drive)).toBe(false);
		kept('riding again');
	});
});

describe('the enlarged radar, held on foot (#3395)', () => {
	it('is let go of in the saddle and in armour, held or not, and works again on foot', () => {
		const held = after(afoot(), 10, RADAR);
		expect(held.foot!.radar?.on).toBe(true);
		for (const hand of [STILL, RADAR]) {
			let run = after(held, 1, use);
			expect(run.drive?.cls).toBe('cyclone');
			run = after(run, 30, hand);
			expect(run.foot!.radar?.on, 'riding').toBe(false);
			run = after(after(run, 1, change), CHANGE, hand);
			expect(run.foot!.radar?.on, 'in armour').toBe(false);
			run = after(after(after(run, 1, change), CHANGE + 30, STILL), 1, use);
			expect(run.drive ?? null).toBeNull();
			expect(after(run, 5, STILL).foot!.radar?.on, 'on foot again').toBeFalsy();
			expect(after(run, 5, RADAR).foot!.radar?.on, 'pressed again').toBe(true);
		}
	});
});
