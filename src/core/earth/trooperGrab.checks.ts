// A Shock Trooper up close to somebody on foot, for the tests of its grab (#4073).
import { expect } from 'vitest';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { STAND_STILL } from '../onfoot';
import { placePilot } from '../onfoot/placePilot';
import { code, hands } from '../players/hands.checks';
import { stepRun, type Run, type RunInput, type RunRules, type RunStep } from '../run';
import type { Scout } from './scout';
import { at, dataOf, townOf } from './scout.checks';
import { trooperAt } from './trooper';

const OPEN = '&saddlegun=off';
const { sim, world } = townOf(5, OPEN);
export const grabRules: RunRules = buildCityRules(dataOf(5, OPEN), code, { sim });
/** Out on the open sand. */
export const SAND = at(0, 420);
export const STILL = hands();
/** The Use pressed and let go, as a device says it: the edge, and the button up again. */
export const press = hands({ exit: () => true, exitDown: () => false, exitUp: () => true });
/** ...and kept down: the edge in the first step alone. */
export const holding = (first: boolean) => hands({ exit: () => first, exitDown: () => true });
export const running = hands({ foot: () => ({ ...STAND_STILL, forward: 1, sprint: true }) });

/** One on its feet at `z` m north of `SAND`, looking at somebody it has seen there. */
export function upClose(z: number, id = 50, seen = SAND): Scout {
	const one = trooperAt(world, { x: 0, z: SAND.z + z }, Math.PI, id);
	return {
		...one,
		alert: { ...one.alert, state: 'spotted', sees: true, at: seen },
		trooper: { ...one.trooper!, phase: 'up', sunk: 0, sunkBefore: 0, restMs: 60_000 }
	};
}
/** The pilot on the sand, facing `yaw` (0: at it), and one `z` m in front of them. */
export function facing(z: number, yaw = 0, rules = grabRules): Run {
	const begun = startRun(rules, { from: 'deck', speed: 0, stages: [], draw: 3 });
	return { ...placePilot(begun, rules, SAND, yaw), scouts: [upClose(z)] };
}

export const grabOf = (run: Run) => run.scouts?.find((s) => s.trooper?.grab)?.trooper?.grab;
export const howOf = (run: Run) => run.foot?.tossed?.how;

/** Steps until `until`, or `seconds` are up; `input` by the step. */
export function play(
	run: Run,
	seconds: number,
	input: (t: number, run: Run) => RunInput = () => STILL,
	until: (run: Run) => boolean = () => false,
	rules = grabRules
): { run: Run; steps: RunStep[] } {
	const steps: RunStep[] = [];
	for (let t = 0; t < seconds * 60 && !until(run); t++) {
		const step = stepRun(run, input(t, run), rules);
		steps.push(step);
		run = step.run;
	}
	return { run, steps };
}
/** Somebody just taken hold of, facing `yaw`. */
export function taken(yaw = 0): Run {
	const { run } = play(
		facing(4, yaw),
		4,
		() => STILL,
		(r) => howOf(r) === 'held'
	);
	expect(howOf(run), 'taken hold of').toBe('held');
	return run;
}
