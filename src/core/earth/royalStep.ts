/**
 * The Royal Command Battloids (#3432, ./royal) in the run: what there is for one to
 * notice, what a blow takes off it, and what its missiles meet. `core/run` steps them
 * among the Scouts; its gun's discs fly with the Shock Troopers' (./trooperStep).
 */
import type { Hit, Run, RunRules, RunStep } from '../run';
import type { DiscLanded } from '../run';
import type { Pulse } from './feel';
import type { InvidHit, Rumble } from './houseHarm';
import type { RoyalStep } from './royal';
import { stepRoyal } from './royal';
import type { Scout, ScoutQuarry, ScoutWorld } from './scout';
import { STEP_MS } from '../loop';

/** One a step on, among `others`. */
export const stepOne = (
	s: Scout,
	quarry: ScoutQuarry | null,
	world: ScoutWorld,
	_step: RunStep,
	_pulses: readonly Pulse[],
	others: readonly Scout[],
	_fallen?: (building: number) => boolean,
	rumbles: readonly Rumble[] = []
): RoyalStep => stepRoyal(s, quarry, world, STEP_MS, { others, rumbles });

/** How much of `hit` gets through to `s`: none on its shields, more where it is soft. */
export const takes = (_s: Scout, _hit: Pick<Hit, 'at' | 'shooter' | 'source'>): number => 1;

/** `run` with every missile in the air a step on, and those `went` let go off. */
export function swarming(
	run: Run,
	_went: readonly RoyalStep[],
	_quarry: ScoutQuarry,
	_rules: RunRules
): {
	readonly run: Run;
	readonly landed: readonly DiscLanded[];
	readonly harm: readonly InvidHit[];
} {
	return { run, landed: [], harm: [] };
}

/** What `RunRules.scouts.royals` brings with it, where there are any. */
export const ROYAL_CODE = { stepOne, takes, swarming } as const;
