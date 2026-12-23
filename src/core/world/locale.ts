import { CITY, type CityLayout, type Rect } from '../city/layout';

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
}

/** The SDF-1's hold: every city's place unless its layout names another. */
export const SDF1_HOLD: Locale = {
	ground: { x0: CITY.x0, x1: CITY.x1, z0: CITY.z0, z1: CITY.z1 }
};

/** The place `layout` stands in. */
export function localeOf(layout: CityLayout): Locale {
	return layout.locale ?? SDF1_HOLD;
}
