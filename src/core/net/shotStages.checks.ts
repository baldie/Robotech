// What shotStages.test.ts and shotStages.sweep.test.ts share (#2713).
import { expect } from 'vitest';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import * as onFoot from '../onfoot';
import { stepRun, type Run, type RunInput, type RunRules } from '../run';
import { citySim } from '../city/simCity';
import { buildCityRules } from './cityRules';
import { cityRulesData, type GuardianCode } from '.';
import { isRunStart, startRun } from './start';

export const code: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };
export const SEARCH = '?cityseed=5&death=off';
/**
 * A page's rules, built fresh: each new run draws the next of the rules'
 * supply and raid seeds (a retry gets new ones), so a page opened anew, as
 * every shot is, starts the stream over. The city they stand in is the same
 * one each time, so it is built once (#2713).
 */
export const data = cityRulesData(SEARCH, { seed: 5, lowPower: false, arrival: true });
export const sim = citySim(SEARCH, 5, { lowPower: false, graze: data.graze });
export const fresh = (): RunRules =>
	buildCityRules(cityRulesData(SEARCH, { seed: 5, lowPower: false, arrival: true }), code, { sim });
/** `fresh`, in a city built apart: what the same run is played in a second time. */
export const freshCity = (): RunRules => buildCityRules(data, code);
export const rules = fresh();

/** The recorded input: hands off, the same every step. */
export const still: RunInput = {
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false })
};

export function volleyRun(rules: RunRules): Run[] {
	const start = {
		from: 'chase' as const,
		speed: 150,
		stages: [
			{ kind: 'beacon' as const, pose: 'strike' as const, fireIn: 600, shot: 'hatch' as const },
			{ kind: 'foes' as const, count: 3 }
		]
	};
	expect(isRunStart(start)).toBe(true);
	let run = startRun(rules, start);
	const out = [run];
	for (let i = 0; i < 90; i++) {
		run = stepRun(run, still, rules).run;
		out.push(run);
	}
	return out;
}
