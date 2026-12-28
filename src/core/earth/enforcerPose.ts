/**
 * `?shotenforcer=<m>` (#3426, capture and test only; `sim`): the pilot on foot in the
 * Earth town's main street, an Enforcer that far down it. `?shotenforcer=<m>,house`: a
 * house between them, which it saw them go behind; `,back`: right behind it. With
 * `?bigger=waves`, or it is nothing.
 */
import type { Run, RunRules } from '../run';

const WHERE = ['street', 'house', 'back'] as const;
export interface EnforcerStage {
	readonly kind: 'enforcer';
	readonly off: number;
	readonly where: (typeof WHERE)[number];
}

export const isEnforcerStage = (x: { readonly off?: unknown; readonly where?: unknown }): boolean =>
	typeof x.off === 'number' && x.off >= 5 && x.off <= 200 && WHERE.some((w) => w === x.where);

export function pickShotEnforcer(search: string): EnforcerStage | null {
	void search;
	return null;
}

/** `run` staged so; the same run where there are no Enforcers. */
export function enforcerPose(run: Run, rules: RunRules, stage: EnforcerStage): Run {
	void [rules, stage];
	return run;
}
