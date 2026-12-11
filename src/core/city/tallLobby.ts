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
 * Taste call (silhouettes): which buildings and how many are guesses, not yet
 * seen by David (Taste.md). The kinds a real city puts a tall lobby in, office
 * towers, hotels on their podiums, the round glass lobbies (#243), are likelier;
 * a low or narrow building never has one.
 */
export const TALL_LOBBY = {
	/** The chance by archetype, for a building that can have one. */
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
	/** Never with the ground part narrower than this (m): a slender building's lobby is a corridor. */
	minWidth: 20
} as const;

/** The city's storey (layout CITY.floor): not read from layout.ts, which lays the city out with this. */
export const STOREY_HEIGHT = 4;
/** Its own stream's salt, so no other draw of the building's moves. */
const SALT = 0x633a7e1d;

const partTop = (p: Building['parts'][number]) =>
	p.shape === 'wedge' && p.slope ? p.y1 - p.slope.drop : p.y1;

/**
 * Could this building have a double-height ground floor? Its ground part must
 * hold two whole storeys (the lobby stands in one part), and the building be
 * tall and wide enough.
 */
export function canHaveTallLobby(b: Building): boolean {
	if (b.depot) return false;
	const g = b.parts[0];
	if (!g) return false;
	if (partTop(g) - g.y0 < 2 * STOREY_HEIGHT - 1e-6) return false;
	const storeys = Math.floor((partTop(b.parts.at(-1)!) - g.y0) / STOREY_HEIGHT + 1e-9);
	if (storeys < TALL_LOBBY.minStoreys) return false;
	return Math.min(g.x1 - g.x0, g.z1 - g.z0) >= TALL_LOBBY.minWidth;
}

/** The chance building `b` has one, before its draw: 0 where it cannot. */
export function tallLobbyChance(b: Building): number {
	if (!canHaveTallLobby(b)) return 0;
	const g = b.parts[0]!;
	const storeys = Math.floor((partTop(b.parts.at(-1)!) - g.y0) / STOREY_HEIGHT + 1e-9);
	const share = TALL_LOBBY.share[b.archetype];
	return storeys <= TALL_LOBBY.lowStoreys ? share * TALL_LOBBY.lowScale : share;
}

/** Does building `b` have a double-height ground floor (#633)? */
export function hasTallLobby(b: Building): boolean {
	return !!b.tallLobby && !b.depot;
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
