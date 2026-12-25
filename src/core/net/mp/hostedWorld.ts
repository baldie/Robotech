/**
 * What a shared world is made of (#2434; multiplayer spec section 4.4): its
 * seed and nothing else, so the server and every page build the same city and
 * play by the same rules, whatever the page's link or device.
 */
import { supplySeedStart } from '../../city/supplies';
import type { RunRules } from '../../run';
import { buildCityRules } from '../cityRules';
import { cityRulesData, type CityRulesData, type GuardianCode } from '../rules';
import type { RunStart } from '../start';

/** The world's own query. The waves come for everybody in phase 5. */
export const WORLD_SEARCH = '?biome=city&waves=off';

/** How everybody starts in it: the room's word, never a page's. */
export const WORLD_START: RunStart = { from: 'deck', speed: 0, stages: [] };

/** `waves` (#3030): the Intruders come in it, for everybody (`?mpcoop=on`). */
export function worldData(seed: number, _waves = false): CityRulesData {
	return cityRulesData(WORLD_SEARCH, {
		seed,
		// One city for a phone and a desktop: the full pavement's.
		lowPower: false,
		arrival: false,
		supplySeed: supplySeedStart(`?cityseed=${seed}`)
	});
}

/**
 * What a page may change of the city's look (core/city/pick): `glints`, its own Options > Graphics
 * switch, and `cityink`, only a debug word in the link since #2769.
 */
const GRAPHICS = ['cityink', 'glints'] as const;

/** The query a page builds the world's city from: the world's own, and the page's words in GRAPHICS. */
export function worldCitySearch(search: string, seed: number, _waves = false): string {
	const page = new URLSearchParams(search);
	const out = new URLSearchParams(WORLD_SEARCH);
	out.set('cityseed', String(seed));
	for (const word of GRAPHICS) {
		const said = page.get(word);
		if (said !== null) out.set(word, said);
	}
	return `?${out}`;
}

/** The rules of a shared world, on both sides, from its city's: what waves in it change. */
export function coopRules(rules: RunRules): RunRules {
	return rules;
}

/** The server's rules of it. */
export function hostedRules(seed: number, code: GuardianCode, waves = false): RunRules {
	return coopRules(buildCityRules(worldData(seed, waves), code));
}
