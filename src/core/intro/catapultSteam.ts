/**
 * Prometheus catapult steam (#2140): cel-shaded steam puffs that erupt from
 * the catapult slot behind the Veritech's nozzles while `intro.phase === 'launch'`,
 * billowing outward and dissolving over ~1.5 s as the fighter clears the bow.
 *
 * Pure and engine-free; reuses the cel smoke pool (`core/smoke/puffs`,
 * `render/smoke`). Off by default behind Options > Experimental (`?catapultsteam=on`).
 */
import type { Vec3 } from '../math';
import { emitPuff, type Puffs, type SmokeTuning } from '../smoke/puffs';
import { PROMETHEUS_DECK, type IntroState } from './launch';

/**
 * `?catapultsteam=on` (#2140): view-only toggle for Prometheus deck launch
 * steam. Off by default until David turns it on.
 */
export function pickCatapultSteam(search: string): boolean {
	const raw = new URLSearchParams(search).get('catapultsteam')?.trim().toLowerCase();
	return raw === 'on' || raw === '1' || raw === 'true';
}

/**
 * Taste call (pacing, colour-lighting): 24 deck-level puffs dissolving over
 * 1.5 s, spaced along the catapult run with a time floor so steam erupts
 * immediately on the initial kick.
 */
export const CATAPULT_STEAM: SmokeTuning = {
	lifeMs: 1500,
	spacing: 12,
	capacity: 24,
	radius: [2, 8],
	rise: 3.5,
	everyMs: 90
};

/** Phones and weak GPUs: half the puffs, twice the spacing/cadence. */
export const CATAPULT_STEAM_LOW_POWER: SmokeTuning = {
	...CATAPULT_STEAM,
	spacing: 24,
	capacity: 12,
	everyMs: 180
};

export function catapultSteamTuning(lowPower: boolean): SmokeTuning {
	return lowPower ? CATAPULT_STEAM_LOW_POWER : CATAPULT_STEAM;
}

/** Metres aft of the Veritech origin where the nozzles meet the catapult slot. */
const NOZZLE_AFT = 8;
/** Metres above the deck surface so billboard quads sit cleanly on the track. */
const DECK_CLEARANCE = 1.2;

/**
 * Deck-level emission point behind the launching Veritech along the Prometheus
 * catapult slot, or `null` once the fighter has cleared the bow.
 */
export function catapultSteamPoint(craftX: number): Vec3 | null {
	if (craftX > PROMETHEUS_DECK.bowX) return null;
	return {
		x: craftX - NOZZLE_AFT,
		y: PROMETHEUS_DECK.top + DECK_CLEARANCE,
		z: PROMETHEUS_DECK.z
	};
}

/**
 * Emits a catapult steam puff when the intro is in `'launch'` and the fighter
 * is still on the Prometheus deck. Returns whether a puff was emitted.
 */
export function emitCatapultSteam(
	puffs: Puffs,
	intro: IntroState | null | undefined,
	now: number
): boolean {
	if (intro?.phase !== 'launch') return false;
	const pt = catapultSteamPoint(intro.craft.position.x);
	if (!pt) return false;
	return emitPuff(puffs, pt, now);
}
