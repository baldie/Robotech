/**
 * Where the torn hole in Macross City's ceiling is (#215). Its own module, and
 * kept out of core/arrival/arrival: it reads the city's layout, which only the
 * city's lazy chunk carries (render/arrival), not the space boot.
 */
import type { CeilingBreach } from './arrival';
import { HULL_WALLS, hullDepth, wallDepth, type Hull } from '../city/hull';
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
 * The hole keeps this far, on plan, off the hull's curved faces under the
 * ceiling (#1177: its rounded corners, its bulges), as the doors keep off the
 * corners (arrival/wall WALL_BREACH.margin). A guess (Taste.md, silhouettes).
 */
export const CURVE_CLEAR = 80;

/**
 * Is the ceiling's hole over (x, z), `hx` by `hz` either way, flat ceiling
 * `clear` metres off every curve of the hull under it (#1177)? Each long
 * wall's face, wherever it stands off the wall within reach of the hole along
 * x, must stand `clear` short of the hole's near edge.
 */
export function ceilingClear(
	h: Hull | null | undefined,
	x: number,
	z: number,
	hx: number,
	hz: number,
	clear = CURVE_CLEAR
): boolean {
	if (!h) return true;
	return HULL_WALLS.every((wall) => {
		let d = 0;
		for (let s = x - hx - clear; s <= x + hx + clear + 1e-9; s += 1)
			d = Math.max(d, hullDepth(h, wall, s));
		if (d <= 0) return true;
		const near = Math.min(wallDepth(wall, z - hz), wallDepth(wall, z + hz));
		return near >= d + clear;
	});
}

/**
 * Where the fighter comes in: a bay of the ceiling near the -x end, between
 * two girders and two ribs so none of them crosses the hole, as near over the
 * boulevard as that bay allows, heading down the hold toward the window wall
 * and the battle beyond it. Never over or beside a curve of the hull (#1177):
 * if that bay's spot is, the nearest spot in any bay that is clear.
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
	// Where it fits in bay i, as near `want` as it goes: its z and half its depth.
	const fit = (i: number, at: number) => {
		const z0 = lines[i]!;
		const z1 = lines[i + 1]!;
		const halfZ = Math.min(75, (z1 - z0) / 2 - RIB_CLEAR);
		return { z: clamp(at, z0 + RIB_CLEAR + halfZ, z1 - RIB_CLEAR - halfZ), halfZ };
	};
	const hx = halfX - 10;
	let spot = fit(bay, want);
	if (!ceilingClear(layout.hull, x, spot.z, hx, spot.halfZ)) {
		let best: { z: number; halfZ: number } | null = null;
		for (let i = 0; i < lines.length - 1; i++)
			for (let at = lines[i]!; at <= lines[i + 1]!; at += 1) {
				const f = fit(i, at);
				if (best && Math.abs(f.z - want) >= Math.abs(best.z - want)) continue;
				if (ceilingClear(layout.hull, x, f.z, hx, f.halfZ)) best = f;
			}
		if (best) spot = best;
	}
	const { z, halfZ } = spot;
	return {
		hole: { x, y: CITY.ceiling, z },
		half: { x: hx, z: halfZ },
		heading: { x: 1, y: 0, z: 0 }
	};
}
