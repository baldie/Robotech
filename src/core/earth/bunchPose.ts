/**
 * `?shotbunch=<n>` (#3417, capture and test only; `sim`): the pilot stood in the Cyclone's
 * armour on the Earth town's main street, `n` Scouts bunched ahead, after them.
 */
import type { Run, RunRules } from '../run';

export interface BunchStage {
	readonly kind: 'bunch';
	readonly count: number;
}

export function pickShotBunch(_search: string): BunchStage | null {
	return null;
}

/** `run` staged so; the same run where there are no Scouts, or no Cyclone. */
export function bunchPose(run: Run, _rules: RunRules, _stage: BunchStage): Run {
	return run;
}
