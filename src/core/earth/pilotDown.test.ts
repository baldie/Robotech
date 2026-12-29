// Being killed on foot on Earth (#3461): core says when the player dies on foot
// on Earth, and whether a blast did it, while Macross City and vehicle deaths
// leave `pilotDown` unset.
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../math';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { placePilot } from '../onfoot/placePilot';
import { heardBy, stepEvents } from '../players/events';
import { code, hands } from '../players/hands.checks';
import { rules as cityRules, sim as citySim, start, use } from '../players/stepWorld.checks';
import { stepRun, type Run, type RunInput, type RunRules, type RunStep } from '../run';
import { MINE, NO_MINES, plantMine } from './mines';
import { scoutAt } from './scout';
import { dataOf, townOf } from './scout.checks';

const OPEN = '&saddlegun=off';
const { sim, world } = townOf(5, OPEN);
const earthRules: RunRules = buildCityRules(dataOf(5, OPEN), code, { sim });
const STAND = hands();

const beginEarth = (r = earthRules): Run => startRun(r, { from: 'deck', speed: 0, stages: [] });

function play(run: Run, ticks: number, input: RunInput = STAND, r = earthRules): RunStep[] {
	const steps: RunStep[] = [];
	for (let t = 0; t < ticks; t++) {
		const step = stepRun(run, input, r);
		steps.push(step);
		run = step.run;
		if (run.death.mia) break;
	}
	return steps;
}

const at = (x: number, z: number, y = 0): Vec3 => ({ x, y, z });

describe('Earth pilot-down core event (#3461)', () => {
	it('emits pilotDown { blast: false } when an Invid claw kills the pilot on foot on Earth', () => {
		const start = placePilot(beginEarth(), earthRules, at(-20, 0), 0);
		const run: Run = { ...start, scouts: [scoutAt(world, at(-28, 0), Math.PI / 2)] };
		const steps = play(run, 60 * 10);
		const end = steps.at(-1)!;
		expect(end.death?.mia).toBe(true);
		expect(end.pilotDown).toEqual({ blast: false });
		// Delivered only to the player who died, never to another player.
		const prev = steps.length > 1 ? steps.at(-2)!.run : run;
		const told = { run: end.run, events: stepEvents('ada', prev, end, earthRules) };
		expect(heardBy('ada', told).pilotDown).toEqual({ blast: false });
		expect(heardBy('ben', told).pilotDown).toBeUndefined();
	});

	it('emits pilotDown { blast: true } when a proximity mine blast kills the pilot on foot on Earth', () => {
		const spot = at(-60, 0);
		const standing = placePilot(beginEarth(), earthRules, at(-60, 3), 0);
		const clock = Math.max(standing.clock, MINE.armMs + 100);
		const mines = plantMine({ ...NO_MINES, held: true }, spot, 0, clock - MINE.armMs - 10);
		const run: Run = { ...standing, clock, mines, scouts: [scoutAt(world, spot, 0)] };
		const [step] = play(run, 1);
		expect(step!.death?.mia).toBe(true);
		expect(step!.mines?.blew).toHaveLength(1);
		expect(step!.pilotDown).toEqual({ blast: true });
	});

	it('emits pilotDown { blast: false } on a fatal fall on foot on Earth', () => {
		const standing = placePilot(beginEarth(), earthRules, at(-20, 0), 0);
		const high: Run = {
			...standing,
			scouts: [],
			foot: { ...standing.foot!, position: at(-20, 0, 18), grounded: false, fallFrom: 18 }
		};
		const steps = play(high, 60 * 5);
		const end = steps.at(-1)!;
		expect(end.death?.mia).toBe(true);
		expect(end.pilotDown).toEqual({ blast: false });
	});

	it('does not emit pilotDown when killed while riding the Cyclone on Earth', () => {
		const bike = earthRules.drive!.cars.find((c) => c.cls === 'cyclone')!;
		const beside = placePilot(beginEarth(), earthRules, at(bike.x, bike.z - 0.9), 0);
		const mounted = stepRun(beside, use, earthRules).run;
		expect(mounted.drive?.cls).toBe('cyclone');
		const run: Run = {
			...mounted,
			scouts: [scoutAt(world, at(bike.x + 6, bike.z), -Math.PI / 2)]
		};
		const steps = play(run, 60 * 10);
		const end = steps.at(-1)!;
		expect(end.death?.mia).toBe(true);
		expect(end.pilotDown).toBeUndefined();
	});

	it('leaves Macross City on-foot deaths untouched (no pilotDown event)', () => {
		const cityStart = start(cityRules);
		const street = at(citySim.roam.xs[0]!, citySim.roam.zs[0]!);
		const standing = placePilot(cityStart, cityRules, street, 0);
		expect(standing.noMachine).toBeUndefined();
		const { x, y, z } = standing.foot!.position;
		const high: Run = {
			...standing,
			lead: null,
			foot: { ...standing.foot!, position: { x, y: y + 20, z }, grounded: false, fallFrom: y + 20 }
		};
		const steps = play(high, 60 * 5, STAND, cityRules);
		const end = steps.at(-1)!;
		expect(end.death?.mia).toBe(true);
		expect(end.pilotDown).toBeUndefined();
	});
});
