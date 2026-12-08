/**
 * The way the intruder leads the player through Macross City (#226): down
 * through the torn ceiling on the arrival's own route, then on, gliding down
 * into the boulevard's canyon and along it to the window wall, beyond which
 * the battle is. The boulevard is the city's widest street and runs the
 * length of the hold, so the street itself points the way.
 *
 * Its own module: it reads the city's layout, which only the city's lazy
 * chunk carries (render/arrival). guide/lead steps along what this builds.
 *
 * Taste call (taste:pacing): the heights and distances are guesses, cheap to
 * change. The cruise height clears the signal gantries (24-25.4 m) and the
 * elevated highway (27 m) over the boulevard with room for the fighter, and
 * sits under the taller towers either side.
 */
import { arrivalRoute, type CeilingBreach } from '../arrival/arrival';
import { CITY, type CityLayout } from '../city/layout';
import type { Vec3 } from '../math';
import { buildPath, pointAt, sampledPath, type Path } from '../mission/path';

export const LEAD_ROUTE = {
	/** Height over the boulevard it cruises at. */
	cruise: 48,
	/** It is down to cruise this far before the blocks end at the esplanade. */
	level: 300,
	/** Waypoints down the boulevard, this far apart. */
	spacing: 200,
	/** Its last point: this far in front of the window wall, this high. */
	glass: 55,
	end: 70
} as const;

const SEGMENT = 48;

/** The boulevard's line across the hold (z), or the hole's when the layout has none. */
export function boulevardZ(layout: CityLayout, breach: CeilingBreach): number {
	return layout.streets.find((s) => s.median > 0)?.at ?? breach.hole.z;
}

/**
 * The whole route: the arrival's (so on the way down the intruder is on the
 * player's own line, ahead of it), then on along the hold to the glass.
 */
export function leadRoute(breach: CeilingBreach, boulevard: number): Path {
	const arrival = arrivalRoute(breach);
	const end = pointAt(arrival, arrival.total);
	// A point back along the arrival, so the curve leaves its end on its heading.
	const back = pointAt(arrival, arrival.total - 120);
	// A steady glide down the hold, the boulevard under it, into its canyon at
	// the far end: shallow enough (about 10 degrees) to stay in the chase view
	// of a player flying level behind it. Points every `spacing` hold the curve
	// to the line (one long span would sag toward the gantries).
	const blockEnd = CITY.x1 - CITY.esplanade;
	const low = blockEnd - LEAD_ROUTE.level;
	const waypoints: Vec3[] = [back, end];
	for (let x = end.x + LEAD_ROUTE.spacing; x < low; x += LEAD_ROUTE.spacing) {
		const t = (x - end.x) / (low - end.x);
		waypoints.push({ x, y: end.y + (LEAD_ROUTE.cruise - end.y) * t, z: boulevard });
	}
	waypoints.push({ x: low, y: LEAD_ROUTE.cruise, z: boulevard });
	waypoints.push(
		{ x: blockEnd, y: LEAD_ROUTE.cruise, z: boulevard },
		{ x: CITY.x1 - LEAD_ROUTE.glass, y: LEAD_ROUTE.end, z: boulevard }
	);
	const onward = buildPath(waypoints, SEGMENT);
	// Drop the lead-in from `back`: the arrival's own samples cover it.
	const tail = onward.samples.slice(SEGMENT + 1);
	return sampledPath([...arrival.samples, ...tail]);
}
