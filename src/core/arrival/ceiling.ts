/**
 * Where the torn hole in Macross City's ceiling is (#215). Its own module, and
 * kept out of core/arrival/arrival: it reads the city's layout, which only the
 * city's lazy chunk carries (render/arrival), not the space boot.
 */
import type { CeilingBreach } from './arrival';
import { CITY, pilasters, type CityLayout } from '../city/layout';
import { clamp } from '../math';

/** The girders' ribs along the hold, as render/city/build.ts draws them. */
function ribs(): number[] {
	const out: number[] = [];
	for (let z = CITY.z0 + 175; z < CITY.z1 - 20; z += 350) out.push(z);
	return out;
}
/** Half the girders' and ribs' widths, plus a margin, kept clear of the hole. */
const GIRDER_CLEAR = 15;
const RIB_CLEAR = 13;

/**
 * Where the fighter comes in: a bay of the ceiling near the -x end, between
 * two girders and two ribs so none of them crosses the hole, as near over the
 * boulevard as that bay allows, heading down the hold toward the window wall
 * and the battle beyond it.
 */
export function ceilingBreach(layout: CityLayout): CeilingBreach {
	const girders = pilasters();
	const x = (girders[0]! + girders[1]!) / 2;
	const halfX = (girders[1]! - girders[0]!) / 2 - GIRDER_CLEAR;
	const boulevard = layout.streets.find((s) => s.median > 0);
	const want = boulevard?.at ?? 0;
	const lines = [CITY.z0, ...ribs(), CITY.z1];
	let bay = 0;
	for (let i = 0; i < lines.length - 1; i++) if (want >= lines[i]!) bay = i;
	const z0 = lines[bay]!;
	const z1 = lines[bay + 1]!;
	const halfZ = Math.min(75, (z1 - z0) / 2 - RIB_CLEAR);
	const z = clamp(want, z0 + RIB_CLEAR + halfZ, z1 - RIB_CLEAR - halfZ);
	return {
		hole: { x, y: CITY.ceiling, z },
		half: { x: halfX - 10, z: halfZ },
		heading: { x: 1, y: 0, z: 0 }
	};
}
