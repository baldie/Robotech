// The Cyclone's wheelie (#3235) in a run's rules and its steps: what core/net
// wires up. How the wheel lifts is core/drive/wheelie's tests.
import { describe, expect, it } from 'vitest';
import { citySim } from '../city/simCity';
import { DRIVE, WHEELIE, pickWheelie } from '../drive';
import * as onFoot from '../onfoot';
import { placePilot } from '../onfoot/placePilot';
import { code, hands, use } from '../players/stepWorld.checks';
import { stepRun, type Run, type RunInput, type RunRules } from '../run';
import { buildCityRules } from './cityRules';
import { cityRulesData } from './index';
import { startRun } from './start';

const BASE = '?biome=earth&cityseed=5';
const { graze } = cityRulesData(BASE, { seed: 5, lowPower: false, arrival: false });
const sim = citySim(BASE, 5, { lowPower: false, graze });
const rulesFor = (more = '') =>
	buildCityRules(cityRulesData(BASE + more, { seed: 5, lowPower: false, arrival: false }), code, {
		sim
	});
const play = (run: Run, ticks: number, input: RunInput, rules: RunRules) => {
	for (let t = 0; t < ticks; t++) run = stepRun(run, input, rules).run;
	return run;
};
/** Riding down the main street at `speed`, with the button held and the stick pulled back for half a second. */
function pulled(rules: RunRules, speed: number): Run {
	const run = startRun(rules, { from: 'deck', speed: 0, stages: [] });
	const left = run.cars![0]!;
	const beside = placePilot(run, rules, { x: left.x, y: 0, z: left.z - 0.9 }, 0);
	const on = play(beside, 1, use, rules);
	const heading = Math.PI / 2;
	const riding: Run = {
		...on,
		drive: { ...on.drive!, x: -120, z: 0, heading, vx: speed, vz: 0 },
		foot: { ...on.foot!, yaw: heading, facing: heading, pitch: 0 },
		tank: { level: 10, max: 10 },
		scouts: []
	};
	const back = hands({ foot: () => ({ ...onFoot.STAND_STILL, forward: -1, gas: true }) });
	return play(riding, 30, back, rules);
}

describe('the Cyclone’s wheelie in a run (#3235)', () => {
	it('is only with the toggle on', () => {
		expect(['?wheelie=on', '', '?wheelie=off'].map(pickWheelie)).toEqual([true, false, false]);
		expect(rulesFor('&wheelie=on').drive!.tuning).toEqual({ ...DRIVE, wheelie: WHEELIE });
		expect(rulesFor().drive!.tuning).toBe(DRIVE);
	});

	it('lifts the wheel by the hands on the input record, and is plain data', () => {
		const { drive } = pulled(rulesFor('&wheelie=on'), 25);
		expect(drive!.wheelie ?? 0).toBeGreaterThan(WHEELIE.front.most * 0.8);
		expect(drive!.vx).toBeGreaterThan(25);
		expect(JSON.parse(JSON.stringify(drive))).toEqual(drive);
		const off = pulled(rulesFor(), 25).drive!;
		expect(off).not.toHaveProperty('wheelie');
		expect(off.vx).toBeLessThan(15);
	});
});
