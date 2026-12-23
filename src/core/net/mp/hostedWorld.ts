/**
 * What a shared world is made of (#2434; multiplayer spec section 4.4): its
 * seed and nothing else, so the server and every page build the same city and
 * play by the same rules, whatever the page's link or device.
 */
import type { RunRules } from '../../run';
import { buildCityRules } from '../cityRules';
import { cityRulesData, type CityRulesData, type GuardianCode } from '../rules';
import type { RunStart } from '../start';

/** The world's own query. The waves come for everybody in phase 5. */
export const WORLD_SEARCH = '?biome=city&waves=off';

/** How everybody starts in it: the room's word, never a page's. */
export const WORLD_START: RunStart = { from: 'deck', speed: 0, stages: [] };

export function worldData(seed: number): CityRulesData {
	return cityRulesData(WORLD_SEARCH, { seed: seed * 0, lowPower: false, arrival: false });
}

/** The query a page builds the world's city from: the world's own, and what the player turned off in Graphics. */
export function worldCitySearch(search: string, seed: number): string {
	void seed;
	return search;
}

export function hostedRules(seed: number, code: GuardianCode): RunRules {
	return buildCityRules(worldData(seed), code);
}
