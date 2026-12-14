// Where the targeting beacon lies (#927): a step inside a shop's street door,
// in a building picked by the city's seed, well away from Minmei's two shops
// and never in a depot. Apart from core/beacon/beacon so the rules never pull
// in the city's interiors. Also the city's roofs as the plant reads them.
import { seeded } from '../breach/random';
import type { CityLayout } from '../city/layout';
import { streetDoorsOf } from '../city/interior';
import { roofRooms } from '../city/roofRooms';
import type { Vec3 } from '../math';
import type { BeaconSite, RoofPart } from './beacon';

/** It lies this far in from the door (m), and this far on plan from any of `avoid` at least. */
export const SITE = { inward: 2.4, apart: 250 } as const;

/**
 * The beacon's shelf in `layout`: the seed's pick of the ordinary buildings
 * with a shop door on the street, `apart` from each of `avoid` (Minmei's
 * shops). The same for the same city; null if none has a shop door.
 */
export function beaconSite(
	layout: CityLayout,
	avoid: readonly Vec3[] = [],
	t: typeof SITE = SITE
): BeaconSite | null {
	const rnd = seeded(((layout.seed * 53 + 927) ^ 0x5bd1e995) >>> 0);
	const ids = layout.buildings.map((_, i) => i);
	// Shuffled by the seed, then the first that fits.
	for (let i = ids.length - 1; i > 0; i--) {
		const j = Math.floor(rnd() * (i + 1));
		[ids[i], ids[j]] = [ids[j]!, ids[i]!];
	}
	for (let pass = 0; pass < 2; pass++)
		for (const id of ids) {
			const b = layout.buildings[id]!;
			if (b.depot || b.prefab) continue;
			const cx = (b.lot.x0 + b.lot.x1) / 2,
				cz = (b.lot.z0 + b.lot.z1) / 2;
			if (pass === 0 && avoid.some((a) => Math.hypot(a.x - cx, a.z - cz) < t.apart)) continue;
			const door = streetDoorsOf(layout, id).find((d) => d.shop && d.street);
			if (!door) continue;
			const mx = (door.a[0] + door.b[0]) / 2,
				mz = (door.a[1] + door.b[1]) / 2;
			const ol = Math.hypot(door.out[0], door.out[1]) || 1;
			const ox = door.out[0] / ol,
				oz = door.out[1] / ol;
			return {
				building: id,
				at: { x: mx - ox * t.inward, y: door.y0, z: mz - oz * t.inward },
				yaw: Math.atan2(ox, oz)
			};
		}
	return null;
}

/**
 * Every building part's top, as the plant reads roofs (core/beacon roofUnder),
 * each with the roofed rooms standing on it (#1096): the headhouse where the
 * stair and the lift come out.
 */
export function roofParts(layout: CityLayout): RoofPart[] {
	const rooms = roofRooms(layout);
	const out: RoofPart[] = [];
	layout.buildings.forEach((b, building) => {
		for (const p of b.parts) {
			const on = rooms.filter((m) => m.building === building && Math.abs(m.on - p.y1) < 1e-6);
			out.push({
				building,
				x0: p.x0,
				x1: p.x1,
				z0: p.z0,
				z1: p.z1,
				y0: p.y0,
				y1: p.y1,
				...(on.length ? { rooms: on } : {})
			});
		}
	});
	return out;
}
