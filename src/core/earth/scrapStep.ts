/**
 * Scrap's part of `stepRun` (#3438; what there is of it is ./scrap): the hold that
 * takes it, the pieces that fly to the pilot, and the new spots a beaten wave
 * brings. `stepRun` calls these; the order is its own.
 */
import type { Hold } from '../hold/hold';
import type { Vec3 } from '../math';
import type { Run, RunRules, RunStep } from '../run';
import type { Scrap, ScrapPart, ScrapPlace, ScrapTuning } from './scrap';
import type { HouseParts } from './scrapPlaces';

/** Scrap's rules, on Earth alone. */
export interface ScrapRules {
	readonly tuning: ScrapTuning;
	/** Its own code, as the trucks' is: only a run on Earth loads it. */
	readonly code: typeof SCRAP_CODE;
	readonly places: readonly ScrapPlace[];
	readonly houses: HouseParts;
}

/** What scrap did this step. */
export interface ScrapTold {
	/** A spot being worked at. */
	readonly working?: Vec3;
	/** One emptied: where, and how many pieces came out. */
	readonly out?: { readonly at: Vec3; readonly pieces: number };
	/** What reached the pilot. */
	readonly got?: number;
}

function scrapAtStart(rules: RunRules, pilot: Vec3, seed: number): Scrap {
	void [rules, pilot];
	return { have: 0, spots: [], laid: 0, seed };
}

/** Where `place`'s part is now, as far as it is known: with its car, or at the edge of its fallen house. */
export function partNow(run: Run, rules: RunRules, place: number, sure = false): ScrapPart | null {
	void [run, rules, place, sure];
	return null;
}

/** The shining place in the pilot's reach that they face, or are at already. */
export function salvageNow(run: Run, rules: RunRules): number | null {
	void [run, rules];
	return null;
}

const salvageOffer = (run: Run, rules: RunRules): 'salvage' | 'pickSalvage' | null =>
	salvageNow(run, rules) === null ? null : 'salvage';

const salvageHold = (run: Run, rules: RunRules): Hold | null => {
	void [run, rules];
	return null;
};

/** The step's scrap, once everything has moved. */
function scrapStep(step: RunStep, rules: RunRules): RunStep {
	void rules;
	return step;
}

/** What `RunRules.scrap` brings with it, for `stepRun` and the page. */
export const SCRAP_CODE = {
	scrapAtStart,
	partNow,
	salvageNow,
	salvageOffer,
	salvageHold,
	scrapStep
} as const;
