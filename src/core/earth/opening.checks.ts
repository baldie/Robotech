// What the opening's tests share (#2913): its rules, and a pilot who walks where they are told.
import { expect } from 'vitest';
import { citySim } from '../city/simCity';
import { cityRulesData } from '../net';
import { buildCityRules } from '../net/cityRules';
import { startRun, type RunStart } from '../net/start';
import * as onFoot from '../onfoot';
import { code, hands } from '../players/stepWorld.checks';
import { stepRun, type Run, type RunInput, type RunRules, type RunStep } from '../run';
import type { Opening } from './opening';
import type { Spot } from './passage';

export function rulesAt(at: string, more = '', seed = 5): RunRules {
	const search = `?biome=earth&cityseed=${seed}&at=${at}${more}`;
	const data = cityRulesData(search, { seed, lowPower: false, arrival: false });
	return buildCityRules(data, code, {
		sim: citySim(search, seed, { lowPower: false, graze: data.graze })
	});
}

export const begin = (r: RunRules, more: Partial<RunStart> = {}): Run =>
	startRun(r, { from: 'deck', speed: 0, stages: [], ...more });

/** The run's opening, which must be on. */
export function openingOf(run: Run): Opening {
	expect(run.opening, 'the opening is on').toBeDefined();
	return run.opening!;
}
export const isOpening = (run: Run) => !!run.opening;

export function play(run: Run, ticks: number, input: RunInput, r: RunRules): RunStep[] {
	const steps: RunStep[] = [];
	for (let t = 0; t < ticks; t++) steps.push(stepRun(steps.at(-1)?.run ?? run, input, r));
	return steps;
}
export const after = (run: Run, ticks: number, input: RunInput, r: RunRules) =>
	play(run, ticks, input, r).at(-1)!.run;

/** `run` stepped until `done`, at most `ticks`. */
export function until(
	run: Run,
	done: (run: Run) => boolean,
	ticks: number,
	r: RunRules,
	input: RunInput = hands()
): RunStep[] {
	const steps: RunStep[] = [];
	for (let t = 0; t < ticks && !done(steps.at(-1)?.run ?? run); t++)
		steps.push(stepRun(steps.at(-1)?.run ?? run, input, r));
	expect(done(steps.at(-1)?.run ?? run), 'got there in time').toBe(true);
	return steps;
}

/** `rules`' run as the turn ends, a step from the ride (#2914): the Cyclone filled and started, however that was done. */
export function turned(rules: RunRules): Run {
	const run = begin(rules);
	const yard = after(
		until(run, (r) => openingOf(r).phase === 'yard', 500, rules).at(-1)!.run,
		1,
		hands(),
		rules
	);
	const kit = rules.drive!;
	const car = kit.cars.find((c) => c.cls === 'cyclone')!;
	const drive = kit.code.boardCar({ car, runs: true }, yard.cars, kit.tuning);
	const foot = kit.code.seatedPilot(yard.foot!, drive, kit.code.STILL, rules.foot!.tuning);
	const on: Run = {
		...yard,
		drive,
		foot,
		footBefore: foot,
		tank: { ...yard.tank!, level: rules.cells!.tuning.start }
	};
	return until(on, (r) => openingOf(r).phase === 'ride', 400, rules).at(-1)!.run;
}

/** Walked straight to each of `spots` in turn, turning by the stick as a player does; `near` (m) of the last is there. */
export function walked(run: Run, spots: readonly Spot[], r: RunRules, near = 1.2): Run {
	for (const spot of spots) {
		let far = Infinity;
		for (let t = 0; t < 60 * 20; t++) {
			const p = run.foot!.position;
			far = Math.hypot(spot.x - p.x, spot.z - p.z);
			if (far < near) break;
			const off = Math.atan2(spot.x - p.x, spot.z - p.z) - run.foot!.yaw;
			const turn = Math.atan2(Math.sin(off), Math.cos(off));
			const foot = () => ({ ...onFoot.STAND_STILL, forward: 1, turn });
			run = stepRun(run, hands({ foot }), r).run;
		}
		expect(far, `walked to ${spot.x.toFixed(1)}, ${spot.z.toFixed(1)}`).toBeLessThan(near);
	}
	return run;
}

/** Turned on the spot to face `at`. */
export function facing(run: Run, at: Spot, r: RunRules): Run {
	for (let t = 0; t < 30; t++) {
		const p = run.foot!.position;
		const off = Math.atan2(at.x - p.x, at.z - p.z) - run.foot!.yaw;
		const turn = Math.atan2(Math.sin(off), Math.cos(off));
		run = stepRun(run, hands({ foot: () => ({ ...onFoot.STAND_STILL, turn }) }), r).run;
	}
	return run;
}
