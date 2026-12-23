/** Pods stare at Minmei dolls (#2582). Stubs: nothing stares yet. */
import type { Lead } from '../guide/lead';
import type { Quarry, RoamRules } from '../guide/roam';

export interface DollStareTuning {
	readonly near: readonly [number, number];
	readonly ms: readonly [number, number];
	readonly lookMs: number;
	readonly firstMs: number;
	readonly square: number;
}

export const DOLL_STARE: DollStareTuning = {
	near: [6, 45],
	ms: [5500, 6500],
	lookMs: 250,
	firstMs: 3000,
	square: 0.1
};

export function pickDollStare(_search: string): DollStareTuning | null {
	return null;
}

export function raptAlert(foe: Lead, _rules: RoamRules, _quarry: Quarry, _dtMs: number): Lead {
	return foe;
}
