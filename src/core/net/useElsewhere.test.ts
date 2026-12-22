/**
 * The Battloid's grapple is on for everyone (#2476), and the Use does what it
 * did wherever no foe or car is in reach: getting out and in, a store's door,
 * a depot's rack and its store. Each press is played on the city's own rules
 * (core/net/cityRules, a room's and a single player's alike) as they ship, and
 * again with `?grapple=off`: the same offers and the same run, step for step.
 */
import { describe, expect, it } from 'vitest';
import { citySim, type CitySim } from '../city/simCity';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import * as onFoot from '../onfoot';
import {
	grabNow,
	liftNow,
	stepRun,
	storeNow,
	useOffer,
	type Run,
	type RunInput,
	type RunRules
} from '../run';
import { buildCityRules } from './cityRules';
import { cityRulesData, type GuardianCode } from '.';
import { startRun, type StartStage } from './start';

const code: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };

/** The Use pressed on the listed steps, the sticks let go. */
function presses(at: readonly number[]): RunInput {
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

const sims = new Map<string, CitySim>();

/** `pose`'s city with `word` added to the link, the run stood there. */
function stood(pose: string, word: string, stages: (rules: RunRules) => readonly StartStage[]) {
	const search = `?cityseed=5&at=${pose}`;
	const data = (s: string) => cityRulesData(s, { seed: 5, lowPower: false, arrival: false });
	const sim =
		sims.get(search) ?? citySim(search, 5, { lowPower: false, graze: data(search).graze });
	sims.set(search, sim);
	const rules = buildCityRules(data(search + word), code, { sim });
	return { rules, run: startRun(rules, { from: 'title', speed: 0, stages: stages(rules) }) };
}

/** Plays `uses` over `steps` as it ships and with the grapple off: what each step offered, and the runs. */
function both(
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

describe('the Use with the grapple on, no foe or car in reach (#2476)', () => {
	it('gets the pilot out of the Battloid, and back in', () => {
		const { offers, runs } = both('backtohull', () => [], [2, 40], 60);
		expect(offers[0]).toBe('out');
		expect(runs[10]!.foot).not.toBeNull();
		expect(offers[39]).toBe('in');
		expect(runs.at(-1)!.foot).toBeNull();
	});

	it('reaches in through a store’s door for the disc', () => {
		const { offers, runs } = both('reach', () => [], [60], 240);
		expect(offers[60]).toBe('reach');
		expect(runs[70]!.mode?.reach).toBeDefined();
		expect(runs.at(-1)!.cassette?.phase).toBe('carried');
		expect(runs.at(-1)!.foot).toBeNull();
	});

	it('takes a depot’s toolkit from its rack', () => {
		const { offers, runs } = both(
			'chase',
			() => [{ kind: 'repair', pose: 'rack', out: null }],
			[2],
			10
		);
		expect(offers[0]).toBe('kit');
		expect(runs.at(-1)!.repair?.toolkit).toBe(true);
	});

	it('leaves a depot’s store open to the pilot at its console', () => {
		const { rules, runs } = both(
			'chase',
			(r) => {
				const { at } = r.consoles![0]!;
				return [
					{ kind: 'pilot', at, yaw: 0 },
					{ kind: 'store', left: 30, dolls: 12 }
				];
			},
			[2],
			10
		);
		expect(storeNow(runs[0]!, rules)).not.toBeNull();
		expect(storeNow(runs.at(-1)!, rules)).not.toBeNull();
	});
});
