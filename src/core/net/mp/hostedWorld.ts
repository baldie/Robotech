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

/** The world's own query: one the waves come in (#3030), or a quiet city (`?mpcoop=off`). */
export const WORLD_SEARCH = '?biome=city&waves=off';
export const WAVES_SEARCH = '?biome=city';
const searchOf = (waves: boolean) => (waves ? WAVES_SEARCH : WORLD_SEARCH);

/** How everybody starts in it: the room's word, never a page's. */
export const WORLD_START: RunStart = { from: 'deck', speed: 0, stages: [] };
/**
 * ...and in one the waves come in (#3030): through the wall's doors, as a run
 * alone does, with the first wave's Intruder gone on ahead of whoever is first.
 */
export const WAVES_START: RunStart = { from: 'arrival', speed: 150, stages: [] };

/** `waves` (#3030): the Intruders come in it, for everybody; without, a quiet world (`?mpcoop=off`). */
export function worldData(seed: number, waves = false): CityRulesData {
	return cityRulesData(searchOf(waves), {
		seed,
		// One city for a phone and a desktop: the full pavement's.
		lowPower: false,
		arrival: waves,
		supplySeed: supplySeedStart(`?cityseed=${seed}`)
	});
}

/**
 * What a page may change of the city's look (core/city/pick): `glints`, its own Options > Graphics
 * switch, and `cityink`, only a debug word in the link since #2769.
 */
const GRAPHICS = ['cityink', 'glints'] as const;

/** The query a page builds the world's city from: the world's own, and the page's words in GRAPHICS. */
export function worldCitySearch(search: string, seed: number, waves = false): string {
	const page = new URLSearchParams(search);
	const out = new URLSearchParams(searchOf(waves));
	out.set('cityseed', String(seed));
	for (const word of GRAPHICS) {
		const said = page.get(word);
		if (said !== null) out.set(word, said);
	}
	return `?${out}`;
}

/**
 * The rules of a shared world, on both sides, from its city's: with waves in
 * them (#3030) it plays no cut scenes (#1599), and past the third wave's boss
 * they go on by themselves, with no Victory and nobody asked (#3034, #1976 A).
 */
export function coopRules(rules: RunRules): RunRules {
	const { waves, beacon } = rules;
	if (!waves) return rules;
	return {
		...rules,
		cutScenes: false,
		// Its strike asks nobody whether cut scenes play (core/run `strikeCutOn`): the
		// Destroid walks out to fire instead (#927), and holds nobody.
		...(beacon ? { beacon: { ...beacon, cut: null } } : {}),
		waves: { ...waves, onward: true }
	};
}

/** The server's rules of it. */
export function hostedRules(seed: number, code: GuardianCode, waves = false): RunRules {
	return coopRules(buildCityRules(worldData(seed, waves), code));
}
