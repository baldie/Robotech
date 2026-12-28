// What the tests of a wave coming down out of the sky (#3431) share.
import { citySim } from '../city/simCity';
import { TIERS } from '../combat/damage';
import { cityRulesData } from '../net';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { placePilot } from '../onfoot/placePilot';
import { code, hands } from '../players/stepWorld.checks';
import { applyHit, stepRun, type Run, type RunInput, type RunRules, type RunStep } from '../run';
import type { Spot } from './openGround';
import { inSky } from './arrivals';

export function skyRules(seed: number, words: string): RunRules {
	const search = `?biome=earth&cityseed=${seed}&at=chase${words}`;
	const data = cityRulesData(search, { seed, lowPower: false, arrival: false });
	return buildCityRules(data, code, {
		sim: citySim(search, seed, { lowPower: false, graze: data.graze })
	});
}
/** A run that opens as that wave sets out, the pilot on foot at `spot`. */
export function skyRun(rules: RunRules, spot: Spot = { x: 0, z: 0 }, draw = 0): Run {
	const run = startRun(rules, { from: 'deck', speed: 0, stages: [], draw });
	return placePilot(run, rules, { ...spot, y: 0 }, 0);
}
export function play(
	run: Run,
	seconds: number,
	rules: RunRules,
	each: (s: RunStep, tick: number) => Run | void = () => {},
	input: RunInput = hands()
): Run {
	for (let t = 0; t < seconds * 60 && !run.death.mia; t++) {
		const step = stepRun(run, input, rules);
		run = each(step, t) ?? step.run;
	}
	return run;
}
export const kill = (run: Run, rules: RunRules, id: number, damage: number = TIERS.grunt): Run =>
	applyHit(run, { victim: { kind: 'scout', id }, damage }, rules).run;

export interface Touchdown extends Spot {
	readonly id: number;
	readonly y: number;
	readonly at: number;
	readonly run: Run;
}
/** `run` till the last of its wave is down: where and when each touched the ground, and the run as it did. */
export function untilDown(run: Run, rules: RunRules, each: (now: Run) => Run | void = () => {}) {
	const downs: Touchdown[] = [];
	const last = play(run, 60, rules, ({ run: now }, tick) => {
		for (const s of now.scouts ?? []) {
			if (s.flight?.phase === 'air' || downs.some((d) => d.id === s.id)) continue;
			const { x, y, z } = s.position;
			downs.push({ id: s.id, x, y, z, at: tick / 60, run: now });
		}
		return each(now);
	});
	return { downs, run: last, left: (last.scouts ?? []).filter(inSky).length };
}
