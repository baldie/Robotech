import { CITY, PILASTER, WINDOW_DEPTH, type CityLayout, type Rect } from '../city/layout';

/**
 * Where a city stands (#2775): the size and edges a place hands to the city
 * code the SDF-1 and other places share, so that code never reads the hold's
 * numbers (core/city/layout CITY) itself. What only the SDF-1 has (its walls,
 * ceiling, window, trams and doors) still reads CITY.
 *
 * It grows a field when a shared system needs one, each worked out here for the
 * hold from CITY, so the city keeps today's numbers.
 */
export interface Locale {
	/** The ground it covers, edge to edge: nothing is laid, opened onto or walked past it. */
	readonly ground: Rect;
	/**
	 * The part of `ground` anything is built on: what is fitted to a place (its
	 * far shadow map, its contact field, its tiles) spends nothing on open sand
	 * past it (#2899). Absent: all of it.
	 */
	readonly built?: Rect;
	/** The strips along its walls a parked car keeps out of: none where it has no walls. */
	readonly wallBands: readonly Rect[];
	/** How deep the open promenade at its +x end is (m), no roadside past it: 0 for none. */
	readonly esplanade: number;
	/** How far the window wall's frame stands in from its +x edge (m): 0 where it has no window. */
	readonly windowDepth: number;
	/** A height over everything that stands in it (m): what looks down for a roof looks from here. */
	readonly sky: number;
	/**
	 * How high what casts a shadow here reaches (m): the far shadow map is fitted
	 * from the ground to it, so over the tallest roof, and no higher than needed.
	 */
	readonly castTop: number;
	/**
	 * Whether the ship's walls and ceiling close it in. Only the SDF-1's hold has
	 * them (core/world/city lays them at CITY's numbers); an open place has its
	 * ground for a floor and no ceiling.
	 */
	readonly shell: boolean;
	/**
	 * A small town (#2889): every street a plain one, whatever its width or place,
	 * never a downtown or a shopping street (core/city/streets, core/city/roadMarks). Absent: no.
	 */
	readonly smallTown?: true;
	/**
	 * Left for years. Outdoors (#2893): its cars are dead where they stopped, most
	 * of its street things are down or gone (core/earth/leftStreets), its road is
	 * broken and its paint worn away (render/city/oldRoad). Indoors (#2892): every
	 * building is a home, laid out as a house (core/city/interior), picked over
	 * (core/city/looted) and with its power off. Absent: no.
	 */
	readonly abandoned?: true;
}

/** The SDF-1's hold: every city's place unless its layout names another. */
export const SDF1_HOLD: Locale = {
	ground: { x0: CITY.x0, x1: CITY.x1, z0: CITY.z0, z1: CITY.z1 },
	// The pilasters stand PILASTER.depth out of the walls, the hold's dressing less (core/city/holdDress).
	wallBands: [
		// The end wall, its dressing and its doors (#863): the window end has no road.
		{ x0: CITY.x0 - 10, x1: CITY.x0 + PILASTER.depth + 0.5, z0: CITY.z0, z1: CITY.z1 },
		{ x0: CITY.x0, x1: CITY.x1, z0: CITY.z0 - 10, z1: CITY.z0 + PILASTER.depth + 0.5 },
		{ x0: CITY.x0, x1: CITY.x1, z0: CITY.z1 - PILASTER.depth - 0.5, z1: CITY.z1 + 10 }
	],
	esplanade: CITY.esplanade,
	windowDepth: WINDOW_DEPTH,
	// Just under the ceiling's girders.
	sky: CITY.ceiling - CITY.girderDepth - 1,
	castTop: CITY.ceiling,
	shell: true
};

/** The part of `place` anything is built on. */
export const builtOf = (place: Pick<Locale, 'ground' | 'built'>): Rect =>
	place.built ?? place.ground;

/** The place `layout` stands in. */
export function localeOf(layout: CityLayout): Locale {
	return layout.locale ?? SDF1_HOLD;
}
