/**
 * `?shotroyal=<m>` (#3432, capture and test only; `sim`): the pilot on foot in the Earth
 * town's main street, the pink Royal Command Battloid hanging that far up it, and five
 * Scouts under it that have seen nobody. `?shotroyal=<m>:roused`: they have just fired.
 * With `?bigger=waves`, or it is nothing.
 */
import type { Run, RunRules } from '../run';

export interface RoyalStage {
	readonly kind: 'royal';
	readonly off: number;
	readonly roused: boolean;
}

export const isRoyalStage = (_x: Readonly<Record<string, unknown>>): boolean => false;

export function pickShotRoyal(_search: string): RoyalStage | null {
	return null;
}

/** `run` staged so; the same run where there are none. */
export function royalPose(run: Run, _rules: RunRules, _stage: RoyalStage): Run {
	return run;
}
