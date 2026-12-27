// The Cyclone armour's missiles (#2915) and the proximity mines (#2901): one
// that bursts beside a planted mine sets it off (#3318). Played through
// `stepRun`, from the saddle.
import { describe, expect, it } from 'vitest';
import { citySim } from '../city/simCity';
import { ARMOUR, standsArmoured } from '../drive/armour';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { cityRulesData } from '../net';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { placePilot } from '../onfoot/placePilot';
import { code, hands, use } from '../players/stepWorld.checks';
import { stepRun, type Run, type RunInput, type RunStep } from '../run';
import { MINE } from './mines';
import { scoutAt } from './scout';
import { townOf } from './scout.checks';

// The main street open from end to end, as armour.test has it.
const SEARCH = '?biome=earth&cityseed=5&saddlegun=off';
const data = cityRulesData(SEARCH, { seed: 5, lowPower: false, arrival: false });
const rules = buildCityRules(data, code, {
	sim: citySim(SEARCH, 5, { lowPower: false, graze: data.graze })
});
const STILL = hands();
const MISSILES = hands({ missile: () => true });

function play(run: Run, ticks: number, input: RunInput): RunStep[] {
	const steps: RunStep[] = [];
	for (let t = 0; t < ticks; t++) steps.push(stepRun(steps.at(-1)?.run ?? run, input, rules));
	return steps;
}

/** Stood up in armour on the main street, facing +x, with no Invid about. */
function armoured(): Run {
	const start = startRun(rules, { from: 'deck', speed: 0, stages: [] });
	const left = start.cars![0]!;
	const on = play(placePilot(start, rules, { x: left.x, y: 0, z: left.z - 0.9 }, 0), 1, use)[0]!
		.run;
	const heading = Math.PI / 2;
	const riding: Run = {
		...on,
		drive: { ...on.drive!, x: -40, z: 0, heading, vx: 0, vz: 0 },
		foot: { ...on.foot!, yaw: heading, facing: heading, pitch: 0 },
		tank: { level: 10, max: 10 },
		scouts: []
	};
	const pressed = play(riding, 1, hands({ transform: () => true }))[0]!.run;
	const up = play(pressed, Math.ceil(ARMOUR.changeMs / STEP_MS) + 2, STILL).at(-1)!.run;
	expect(standsArmoured(up.drive)).toBe(true);
	return up;
}

/** `run` with a mine planted at `at`, `ago` ms since. */
const mined = (run: Run, at: Vec3, ago: number = MINE.armMs): Run => ({
	...run,
	mines: { held: false, set: [{ id: 0, at, yaw: 0, setAt: run.clock - ago }], next: 1 }
});
/** The rider looking down at the ground `far` m ahead of them. */
const aimedAt = (run: Run, far: number): Run => ({
	...run,
	foot: { ...run.foot!, pitch: -Math.atan2(ARMOUR.legs.height, far) }
});
/** One salvo, and long enough for all of it to land and a mine to follow. */
const fired = (run: Run): RunStep[] => {
	const away = play(run, 14, MISSILES);
	return [...away, ...play(away.at(-1)!.run, 130, STILL)];
};
const burstsOf = (steps: readonly RunStep[]) => steps.flatMap((s) => s.armour?.bursts ?? []);
const blew = (steps: readonly RunStep[]) => steps.flatMap((s) => s.mines?.blew ?? []);
const off = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
/** The first step with a burst near enough to `mine` to set it off. */
const reached = (steps: readonly RunStep[], mine: Vec3) =>
	steps.find((s) => burstsOf([s]).some((b) => off(b.at, mine) <= MINE.chain));

describe('a mine and the armour’s missiles (#3318)', () => {
	it.each([
		['armed', MINE.armMs],
		['planted this moment', 0]
	])('one bursting beside it sets it off a moment later, %s', (_, ago) => {
		const run = aimedAt(armoured(), 12);
		const mine = { x: run.drive!.x + 12, y: 0, z: 0 };
		const steps = fired(mined(run, mine, ago));
		const hit = reached(steps, mine)!;
		expect(hit, 'a missile burst beside it').toBeDefined();
		expect(hit.run.mines!.set[0]?.goesAt).toBeCloseTo(hit.run.clock + MINE.chainMs, 5);
		expect(blew(steps)).toEqual([{ ...mine, y: MINE.up }]);
		expect(steps.at(-1)!.run.mines!.set).toEqual([]);
	});

	it('one bursting on an Invid beside it does too, the Invid itself too far off to', () => {
		const run = armoured();
		const x = run.drive!.x + 30;
		const { world } = townOf(5, '&saddlegun=off');
		const scout = { ...scoutAt(world, { x, z: 0 }, -Math.PI / 2), id: 1 };
		const mine = { x: x + MINE.near + 0.4, y: 0, z: 0 };
		const steps = fired(mined({ ...run, scouts: [scout] }, mine));
		const hit = reached(steps, mine)!;
		expect(burstsOf([hit]).every((b) => b.onTarget)).toBe(true);
		expect(hit.run.mines!.set[0]?.goesAt).toBeCloseTo(hit.run.clock + MINE.chainMs, 5);
		expect(blew(steps)).toHaveLength(1);
	});

	it('leaves alone one that they all burst well away from', () => {
		const run = aimedAt(armoured(), 12);
		const mine = { x: run.drive!.x + 12, y: 0, z: 12 };
		const steps = fired(mined(run, mine));
		expect(burstsOf(steps)).toHaveLength(ARMOUR.missiles.salvo);
		expect(reached(steps, mine)).toBeUndefined();
		expect(blew(steps)).toEqual([]);
		expect(steps.at(-1)!.run.mines!.set).toEqual([
			{ id: 0, at: mine, yaw: 0, setAt: expect.any(Number) }
		]);
	});
});
