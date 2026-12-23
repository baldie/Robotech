// What useElsewhere.test.ts and useElsewhere.sweep.test.ts share (#2713).
import { expect } from 'vitest';
import { citySim, type CitySim } from '../city/simCity';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import * as onFoot from '../onfoot';
import {
	grabNow,
	liftNow,
	stepRun,
	useOffer,
	type Run,
	type RunInput,
	type RunRules
} from '../run';
import { buildCityRules } from './cityRules';
import { cityRulesData, type GuardianCode } from '.';
import { startRun, type StartStage } from './start';

export const code: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };

/** The Use pressed on the listed steps, the sticks let go. */
export function presses(at: readonly number[]): RunInput {
	let step = -1;
	return {
		launch: () => false,
		intent: () => {
			step++;
			return { pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false };
		},
		transform: () => false,
		exit: () => at.includes(step),
		exitTap: () => at.includes(step),
		fire: () => false,
		foot: () => onFoot.STAND_STILL
	};
}

export const sims = new Map<string, CitySim>();

/** `pose`'s city with `word` added to the link, the run stood there. */
export function stood(
	pose: string,
	word: string,
	stages: (rules: RunRules) => readonly StartStage[]
) {
	const search = `?cityseed=5&at=${pose}`;
	const data = (s: string) => cityRulesData(s, { seed: 5, lowPower: false, arrival: false });
	const sim =
		sims.get(search) ?? citySim(search, 5, { lowPower: false, graze: data(search).graze });
	sims.set(search, sim);
	const rules = buildCityRules(data(search + word), code, { sim });
	return { rules, run: startRun(rules, { from: 'title', speed: 0, stages: stages(rules) }) };
}

/** Plays `uses` over `steps` as it ships and with the grapple off: what each step offered, and the runs. */
export function both(
	pose: string,
	stages: (rules: RunRules) => readonly StartStage[],
	uses: readonly number[],
	steps: number
) {
	const [ships, off] = ['', '&grapple=off'].map((word) => {
		const { rules, run: start } = stood(pose, word, stages);
		const input = presses(uses);
		const offers = [useOffer(start, rules)];
		const runs: Run[] = [start];
		let run = start;
		for (let i = 0; i < steps; i++) {
			run = stepRun(run, input, rules).run;
			offers.push(useOffer(run, rules));
			runs.push(run);
		}
		return { rules, offers, runs };
	});
	// The grapple ships on; the kill switch is what it is compared with.
	expect(ships!.rules.guardian?.tuning.grapple ?? null).not.toBeNull();
	expect(ships!.rules.guardian?.tuning.carry ?? null).not.toBeNull();
	expect(off!.rules.guardian?.tuning.grapple).toBeNull();
	expect(off!.rules.guardian?.tuning.carry).toBeNull();
	// Nothing to grab or lift here.
	expect(grabNow(ships!.runs[0]!, ships!.rules)).toBeNull();
	expect(liftNow(ships!.runs[0]!, ships!.rules)).toBeNull();
	expect(ships!.offers).toEqual(off!.offers);
	expect(JSON.stringify(ships!.runs.at(-1))).toBe(JSON.stringify(off!.runs.at(-1)));
	return ships!;
}
