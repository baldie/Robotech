// What regis.test.ts, core/net/regis.test.ts and the views' tests share (#3916).
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { code, hands } from '../players/hands.checks';
import { stepRun, type Run, type RunInput, type RunRules, type RunStep } from '../run';
import { QUIET, REGIS_CODE, type RegisSaid } from './regis';
import type { RegisStage } from './regisPose';
import { dataOf, townOf } from './scout.checks';

export const { sim, world } = townOf(5);
export const STILL = hands();
/** The town's rules by the link's own words, nobody dying: she goes on whatever the Invid do. */
export const regisRules = (more = ''): RunRules =>
	buildCityRules(dataOf(5, `&death=off${more}`), code, { sim });
/** The same by hand, whatever a link's rules bring; `safe` false, the player can go down. */
export function handRules(safe = true): RunRules {
	const rules = safe ? regisRules() : buildCityRules(dataOf(5), code, { sim });
	return { ...rules, scouts: { ...rules.scouts!, regis: REGIS_CODE } };
}
/** `rules` without her: the Invid left to themselves. */
export function herless(rules: RunRules): RunRules {
	const { regis, ...scouts } = rules.scouts!;
	void regis;
	return { ...rules, scouts };
}
export const start = (rules: RunRules, stages: readonly unknown[] = []): Run =>
	startRun(rules, { from: 'deck', speed: 0, stages } as Parameters<typeof startRun>[1]);
/** ...with nothing to keep her from speaking. */
export const talks = (run: Run): Run => ({ ...run, regis: { ...QUIET, quietMs: 0, restMs: 0 } });
export const stageOf = (who: RegisStage['who'], off = 25): RegisStage => ({
	kind: 'regis',
	who,
	off
});

export interface Played {
	readonly run: Run;
	readonly said: readonly (RegisSaid & { readonly tick: number })[];
}
/** `run` on for `ticks`; `each` sees every step, and may stage what follows it. */
export function play(
	rules: RunRules,
	run: Run,
	ticks: number,
	each: (step: RunStep, tick: number) => Run | void = () => {},
	input: RunInput = STILL
): Played {
	const said: (RegisSaid & { readonly tick: number })[] = [];
	for (let tick = 0; tick < ticks; tick++) {
		const step = stepRun(run, input, rules);
		for (const s of step.regis ?? []) said.push({ ...s, tick });
		run = each(step, tick) ?? step.run;
	}
	return { run, said };
}
