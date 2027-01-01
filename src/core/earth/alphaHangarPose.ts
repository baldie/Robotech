/**
 * `?shothangar=<state>` (#4362, capture and test only; `sim`): the pilot at the
 * hangar with the Alpha Fighter in it, with 40 scrap on them. `street`: out on the
 * street before it; `door`: in its doorway; `cloth`: at the jet, covered; `reveal`:
 * the cloth just coming off; `bare`, `mend1`, `mend2`, `ready`: uncovered, each
 * stage of the repair done; `beta`: before the bigger shape behind it.
 */
import type { Run, RunRules } from '../run';

const STATES = [
	'street',
	'door',
	'cloth',
	'reveal',
	'bare',
	'mend1',
	'mend2',
	'ready',
	'beta'
] as const;
export type HangarState = (typeof STATES)[number];
export interface HangarStage {
	readonly kind: 'hangar';
	readonly state: HangarState;
}

export const isHangarState = (x: unknown): x is HangarState => STATES.some((s) => s === x);

export function pickShotHangar(search: string): HangarStage | null {
	void search;
	return null;
}

export function hangarPose(run: Run, rules: RunRules, { state }: HangarStage): Run {
	void [rules, state];
	return run;
}
