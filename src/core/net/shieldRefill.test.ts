/**
 * The player's shield refills once the hits stop (#2011, #692, #235 B),
 * pinned on the rules the game builds (space and the city, core/net) and
 * stepped only on the fixed tick through `stepRun`: hits land through the
 * one damage path (`applyHit`), then nothing, and by `regenDelayMs + regenMs`
 * (and one look, `CalmTuning.lookMs`) it is full again, under #692's rule and
 * `?shieldregen=old`, with the shield emptied into the hull or not.
 */
import { describe, expect, it } from 'vitest';
import { citySim, type CitySim } from '../city/simCity';
import { shieldFraction, type ShieldTuning } from '../collision/shield';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import { STEP_MS } from '../loop';
import { applyHit, createRun, stepRun, type Run, type RunInput, type RunRules } from '../run';
import { buildCityRules } from './cityRules';
import { buildSpaceRules, cityRulesData, spaceRulesData } from './rules';
import type { GuardianCode } from '.';

const code: GuardianCode = { core: { stepGuardian }, view: { gunAim } };
const SEED = 5;

/** Hands off the stick: level, half throttle. */
const idle: RunInput = {
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false })
};

/** One city for both rules: `?shieldregen=` lays nothing out differently (#2713). */
let sim: CitySim | undefined;
function cityRules(search: string): RunRules {
	const data = cityRulesData(search, { seed: SEED, lowPower: false, arrival: false });
	sim ??= citySim(search, SEED, { lowPower: false, graze: data.graze });
	return buildCityRules(data, code, { sim });
}

/** `hits` full blows on the machine, from dead ahead, at once. */
function struck(run: Run, rules: RunRules, hits: number): Run {
	for (let k = 0; k < hits; k++)
		run = applyHit(
			run,
			{
				victim: { kind: 'machine' },
				damage: 1,
				flare: { strength: 1, direction: { x: 0, y: 0, z: 1 } },
				source: null
			},
			rules
		).run;
	return run;
}

/** Fixed steps, with no input, until `ms` have passed. */
function wait(run: Run, rules: RunRules, ms: number): Run {
	for (let t = 0; t < ms; t += STEP_MS) run = stepRun(run, idle, rules).run;
	return run;
}

const full = (t: ShieldTuning) => t.regenDelayMs + t.regenMs + (t.calm?.lookMs ?? 0);

describe('the shield refills once the hits stop (#2011)', () => {
	const worlds: [string, (search: string) => RunRules][] = [
		['space', (search) => buildSpaceRules(spaceRulesData(search), code)],
		['the city', cityRules]
	];
	for (const [where, build] of worlds)
		for (const regen of ['', '&shieldregen=old'])
			it(`${where}${regen ? ', ?shieldregen=old' : ''}: full again in its wait and refill, the hull hit or not`, () => {
				const rules = build(`?cityseed=${SEED}&intro=0${regen}`);
				const tuning = rules.shield!;
				expect(tuning.calm === null).toBe(regen !== '');
				// Settled into the run first: a few steps, untouched.
				const start = wait(createRun(rules, 'chase', 150), rules, 500);
				expect(shieldFraction(start.shield, start.clock, tuning)).toBe(1);
				for (const hits of [3, tuning.capacity + 2]) {
					let run = struck(start, rules, hits);
					const left = shieldFraction(run.shield, run.clock, tuning);
					expect(left).toBeLessThan(1);
					// Still waiting just short of the delay: nothing back yet.
					run = wait(run, rules, tuning.regenDelayMs - 100);
					expect(shieldFraction(run.shield, run.clock, tuning)).toBeCloseTo(left, 9);
					run = wait(run, rules, full(tuning) - tuning.regenDelayMs + 100);
					expect(shieldFraction(run.shield, run.clock, tuning)).toBe(1);
				}
			});
});
