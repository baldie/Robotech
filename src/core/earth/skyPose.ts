/**
 * `?shotsky=<s>` (#3431, capture and test only; `sim`): the wave the Earth town's run
 * opens on (`?wave=`), that many seconds into coming down out of the sky.
 */
import type { Run, RunRules } from '../run';

export interface SkyStage {
	readonly kind: 'sky';
	readonly s: number;
}

export const isFallen = (_n: unknown): _n is number => false;

export function pickShotSky(_search: string): SkyStage | null {
	return null;
}

/** `run` staged so; the same run with nobody in the sky. */
export function skyPose(run: Run, _rules: RunRules, _stage: SkyStage): Run {
	return run;
}
