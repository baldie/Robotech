import { seeded } from '../breach/random';
import type { Archetype, Building, CityLayout } from './layout';
import { interiorSeed } from './stairFrame';

/**
 * Double-height ground floors (#633). David, 2026-12-10: "for some building
 * interiors, the first floor could be 2 stories tall inside." A share of
 * Macross City's buildings get a lobby, atrium or showroom whose ceiling is
 * two storeys up: the floor that would have been storey 2 is left out.
 *
 * The choice is the layout's (`Building.tallLobby`, set as cityLayout lays the
 * city out), made here from the city's seed and nothing else, so it is the same on every visit to a pinned
 * `?cityseed` and every reader agrees without building an inside: the
 * interior (interior.ts) leaves the floor out, the facade (facade.ts, the
 * city's shader) glazes the two storeys as one tall pane, the breaking glass
 * (glass.ts) breaks those panes, and the lift (lifts.ts) skips the floor.
 * Standard; `?atrium=off` is the kill switch (core/city/pick pickTallLobbies).
 *
 * Every high-rise has one (#1095). David, 2026-12-12: "the higher story
 * buildings should all have the expanded ceiling 1st floors". Above
 * `lowStoreys`, a building that can hold one always does, narrow or not: a
 * slender tower's lobby is still two storeys tall (Taste.md).
 *
 * Under that, which buildings and how many are guesses, not yet seen by David
 * (Taste.md). The kinds a real city puts a tall lobby in, office towers, hotels
 * on their podiums, the round glass lobbies (#243), are likelier; a low or
 * narrow mid-rise never has one.
 */
export const TALL_LOBBY = {
	/** The chance by archetype, for a mid-rise (up to `lowStoreys`) that can have one: a high-rise always does (#1095). */
	share: {
		lobby: 0.75,
		podium: 0.5,
		block: 0.35,
		stepped: 0.35,
		round: 0.3,
		chamfer: 0.25,
		wedge: 0.12
	} satisfies Record<Archetype, number>,
	/** Never under this many storeys in all: a corner shop has no lobby to speak of. */
	minStoreys: 4,
	/** Up to this many storeys, the chance is scaled by `lowScale`: a mid-rise is less likely to spend a floor on one. */
	lowStoreys: 5,
	lowScale: 0.6,
	/**
	 * Never in a mid-rise with the ground part narrower than this (m): a
	 * slender low building's lobby is a corridor. A high-rise is exempt (#1095):
	 * a slender tower's lobby still rises two storeys, and its narrowest
	 * ground part (about 13 m) holds the stair, lift and landing as a wide one does.
	 */
	minWidth: 20
} as const;

/** The city's storey (layout CITY.floor): not read from layout.ts, which lays the city out with this. */
export const STOREY_HEIGHT = 4;
/** Its own stream's salt, so no other draw of the building's moves. */
const SALT = 0x633a7e1d;

const partTop = (p: Building['parts'][number]) =>
	p.shape === 'wedge' && p.slope ? p.y1 - p.slope.drop : p.y1;

/** Its storeys in all, street to roof (a wedge to its eaves, #664). */
export function storeysOf(b: Building): number {
	const g = b.parts[0];
	if (!g) return 0;
	return Math.floor((partTop(b.parts.at(-1)!) - g.y0) / STOREY_HEIGHT + 1e-9);
}

/** A high-rise (#1095): more storeys than `lowStoreys`, so it always has a tall lobby if it can hold one. */
export function isHighRise(b: Building): boolean {
	return storeysOf(b) > TALL_LOBBY.lowStoreys;
}

/**
 * Could this building have a double-height ground floor? Its ground part must
 * hold two whole storeys (the lobby stands in one part), the building be tall
 * enough, and a mid-rise wide enough. Never a depot.
 */
export function canHaveTallLobby(b: Building): boolean {
	return !whyNoTallLobby(b);
}

/** Why building `b` cannot have one, or undefined if it can. */
export function whyNoTallLobby(
	b: Building
): 'depot' | 'no ground part' | 'ground part under two storeys' | 'too low' | 'narrow' | undefined {
	if (b.depot) return 'depot';
	const g = b.parts[0];
	if (!g) return 'no ground part';
	if (partTop(g) - g.y0 < 2 * STOREY_HEIGHT - 1e-6) return 'ground part under two storeys';
	if (storeysOf(b) < TALL_LOBBY.minStoreys) return 'too low';
	if (isHighRise(b)) return undefined;
	return Math.min(g.x1 - g.x0, g.z1 - g.z0) >= TALL_LOBBY.minWidth ? undefined : 'narrow';
}

/** The chance building `b` has one, before its draw: 0 where it cannot, 1 for a high-rise that can (#1095). */
export function tallLobbyChance(b: Building): number {
	if (!canHaveTallLobby(b)) return 0;
	if (isHighRise(b)) return 1;
	return TALL_LOBBY.share[b.archetype] * TALL_LOBBY.lowScale;
}

/** Does building `b` have a double-height ground floor (#633)? */
export function hasTallLobby(b: Building): boolean {
	return !!b.tallLobby && !b.depot && !b.prefab;
}

/** The building without one. */
function without(b: Building): Building {
	if (!b.tallLobby) return b;
	const rest: { -readonly [K in keyof Building]?: Building[K] } = { ...b };
	delete rest.tallLobby;
	return rest as Building;
}

/** The city with its double-height lobbies chosen: each building's own draw from the city's seed. */
export function withTallLobbies(layout: CityLayout): CityLayout {
	return {
		...layout,
		buildings: layout.buildings.map((b, id) => {
			const rest = without(b);
			const chance = tallLobbyChance(rest);
			if (chance <= 0) return rest;
			const draw = seeded((interiorSeed(layout.seed, id) ^ SALT) >>> 0)();
			return draw < chance ? { ...rest, tallLobby: true as const } : rest;
		})
	};
}

/** The city with none (`?atrium=off`, the kill switch): every ground floor one storey. */
export function withoutTallLobbies(layout: CityLayout): CityLayout {
	if (!layout.buildings.some((b) => b.tallLobby)) return layout;
	return {
		...layout,
		buildings: layout.buildings.map((b) => (b.tallLobby ? without(b) : b))
	};
}
