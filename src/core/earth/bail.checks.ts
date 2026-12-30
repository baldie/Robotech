// What core/earth/bail.test.ts and core/net/bail.test.ts share (#3816).
import { expect } from 'vitest';
import { BAIL } from '../drive';
import { use } from '../players/hands.checks';
import { stepRun, type Run, type RunRules, type RunStep } from '../run';
import { riding, rulesOf, STILL } from './armourSkid.checks';

export const EAST = Math.PI / 2;
/** The town's rules, the main street open from end to end (#3270), with jumping off at speed. */
export const bailRules = (more = '&bail=on') => rulesOf(5, `${more}&saddlegun=off`);
/** The same rules by hand, whatever the switch says. */
export function handRules(): RunRules {
	const rules = bailRules('');
	return { ...rules, drive: { ...rules.drive!, tuning: { ...rules.drive!.tuning, bail: BAIL } } };
}

/** East down the main street at `speed`. */
export const street = (rules: RunRules, speed: number, x = -120) =>
	riding(rules, x, 0, EAST, speed);

/** Get off pressed, then hands off for `ticks`: each step, the press's first. */
export function jumped(run: Run, rules: RunRules, ticks: number): RunStep[] {
	const out = [stepRun(run, use, rules)];
	expect(out[0]!.run.drive ?? null, 'off it').toBeNull();
	for (let t = 0; t < ticks; t++) out.push(stepRun(out.at(-1)!.run, STILL, rules));
	return out;
}

/** The town's one Cyclone as nobody rides it; undefined while somebody does. */
export const bikeOf = (run: Run, rules: RunRules) =>
	run.cars?.find((c) => c.id === rules.drive!.standing![0]!.id);
