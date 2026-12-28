/**
 * `?shottrooper=<m>` (#3425, capture and test only; `sim`): the pilot on foot on
 * the road before a yard of the Earth town, looking over its grass, and a Shock
 * Trooper that far off under it that has just felt them run. With `?bigger=waves`, or it is nothing.
 */
import type { Run, RunRules } from '../run';

export interface TrooperStage {
	readonly kind: 'trooper';
	readonly off: number;
}

export const isTrooperOff = (n: unknown): n is number =>
	typeof n === 'number' && Number.isFinite(n) && n >= 20 && n <= 80;

export function pickShotTrooper(search: string): TrooperStage | null {
	return search === '-' ? { kind: 'trooper', off: 20 } : null;
}

/** `run` staged so; the same run where there are no Shock Troopers. */
export function trooperPose(run: Run, rules: RunRules, { off }: TrooperStage): Run {
	return rules.scouts?.troopers && off < 0 ? { ...run } : run;
}
