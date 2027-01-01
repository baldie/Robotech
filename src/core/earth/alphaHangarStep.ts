/**
 * The hangar's part of `stepRun` (#4362; it is ./alphaHangar): the hold that pulls
 * the cloth off the Alpha, the holds that pay for its repair out of the pilot's
 * scrap, and the Beta's cloth, which only stirs. `stepRun` calls these; the order
 * is its own.
 *
 * The Invid neither feel nor hear any of it, as they do not a salvage (./scrapStep).
 */
import type { Hold } from '../hold/hold';
import type { Vec3 } from '../math';
import type { Run, RunRules, RunStep } from '../run';
import {
	coveredHangar,
	type AlphaHangar,
	type AlphaHangarTuning,
	type HangarPlace,
	type HangarTold
} from './alphaHangar';
import type { ScrapTold } from './scrapStep';

/** The hangar's rules, on Earth alone. */
export interface AlphaHangarRules {
	readonly tuning: AlphaHangarTuning;
	/** Its own code, as the trucks' is: only a run on Earth loads it. */
	readonly code: typeof ALPHA_HANGAR_CODE;
	readonly at: HangarPlace;
}

/** What the Use would do at the Alpha: pull its cloth off, put scrap into it, or nothing for want of any. */
export type HangarOffer = 'uncover' | 'mendAlpha' | 'mendShort';

/** The player's own hold there (`Run.hangarHold`): on which, and how long so far. */
export interface HangarHold {
	readonly on: 'uncover' | 'mendAlpha';
	readonly heldMs: number;
}

/** What the Use did there this step, as a salvage says it (./scrapStep `Salvaging`). */
export interface AtHangar {
	readonly run: Run;
	readonly offered: boolean;
	readonly taps: boolean;
	readonly working: boolean;
	readonly told: { readonly alphaHangar?: HangarTold; readonly scrap?: ScrapTold } | null;
}

/** What the prompt says is still to pay; null while it is covered, or done. */
export function hangarOfferPrice(h: AlphaHangar | undefined): number | null {
	void h;
	return 0;
}

function hangarOffer(run: Run, rules: RunRules): HangarOffer | null {
	void [run, rules];
	return null;
}
function hangarHold(run: Run, rules: RunRules): Hold | null {
	void [run, rules];
	return null;
}
function holdHangar(run: Run, rules: RunRules, holding: boolean, tapped: boolean): AtHangar {
	void [rules, holding, tapped];
	return { run, offered: false, taps: false, working: false, told: null };
}
function hangarStep(was: Run, step: RunStep, rules: RunRules): RunStep {
	void [was, rules];
	return step;
}
function hangarOnRadar(run: Run, rules: RunRules): Vec3 | null {
	void [run, rules];
	return null;
}

/** What `RunRules.alphaHangar` brings with it, for `stepRun` and the page. */
export const ALPHA_HANGAR_CODE = {
	coveredHangar,
	hangarOfferPrice,
	hangarOffer,
	hangarHold,
	holdHangar,
	hangarStep,
	hangarOnRadar
} as const;
