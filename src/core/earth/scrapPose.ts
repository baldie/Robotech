/**
 * `?shotscrap=<kind>[:<state>]` (#3438, capture and test only; `sim`): the pilot before
 * the town's first part of that kind, shining. `held`: half worked out; `out`: its
 * last pieces about to come; `empty`: emptied; `far`: across the room or the street from it.
 */
import type { Run, RunRules } from '../run';
import type { ScrapKind } from './scrap';

export type ScrapState = 'near' | 'held' | 'out' | 'empty' | 'far';

export interface ScrapStage {
	readonly kind: 'scrap';
	readonly part: ScrapKind;
	readonly state: ScrapState;
}

export function pickShotScrap(search: string): ScrapStage | null {
	void search;
	return null;
}

export const isScrapStage = (x: Readonly<Record<string, unknown>>): boolean => {
	void x;
	return false;
};

export function scrapPose(run: Run, rules: RunRules, stage: ScrapStage): Run {
	void [rules, stage];
	return run;
}
