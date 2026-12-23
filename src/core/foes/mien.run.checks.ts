// What mien.run.test.ts and mien.run.sweep.test.ts share (#2713).
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import * as onFoot from '../onfoot';
import { stepRun, type Run, type RunInput, type RunRules } from '../run';
import { citySim } from '../city/simCity';
import { buildCityRules } from '../net/cityRules';
import { cityRulesData, type GuardianCode } from '../net';
import { startRun } from '../net/start';

export const code: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };

export const dataFor = (search: string) =>
	cityRulesData(search, { seed: 5, lowPower: false, arrival: true });
/** One city for every set of rules here: no switch below lays it out differently (#2713). */
export const sim = citySim('?cityseed=5', 5, {
	lowPower: false,
	graze: dataFor('?cityseed=5').graze
});
export const rulesFor = (search: string): RunRules =>
	buildCityRules(dataFor(search), code, { sim });

export const still: RunInput = {
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false })
};

export function play(rules: RunRules, steps: number): Run[] {
	let run = startRun(rules, {
		from: 'chase',
		speed: 150,
		stages: [
			{ kind: 'beacon', pose: 'strike', fireIn: 600_000, shot: 'hatch' },
			{ kind: 'foes', count: 3 }
		]
	});
	const out = [run];
	for (let i = 0; i < steps; i++) {
		run = stepRun(run, still, rules).run;
		out.push(run);
	}
	return out;
}

export const on = rulesFor('?cityseed=5&death=off');
