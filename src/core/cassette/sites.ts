// Where Minmei's cassette is (#450, #439): the record store and the stereo's
// electronics shop. Apart from core/cassette/cassette so the boot (core/run)
// never pulls in the city's interiors: only the city's chunk places them.
import { seeded } from '../breach/random';
import type { CityLayout, Rect } from '../city/layout';
import { streetDoorsOf, type StreetDoor } from '../city/interior';
import { spread } from '../city/placement';
import { lotOnLegs } from '../city/reach';
import type { Vec3 } from '../math';
import { CASSETTE, type CassetteTuning } from './cassette';

/** One of the two shops: its building, its door, and the spot inside. */
export interface Shop {
	readonly building: number;
	readonly door: StreetDoor;
	/** The tape's, or the stereo's, spot: y is the floor. */
	readonly at: Vec3;
	/** Unit, on plan, out of the door to the street. */
	readonly out: { readonly x: number; readonly z: number };
}

export interface CassetteSites {
	readonly store: Shop;
	readonly stereo: Shop;
}

const sites = new WeakMap<CityLayout, CassetteSites | null>();

/** A building's first shop door on the street, or null. Plans its ground floor (a few ms). */
function shopDoor(layout: CityLayout, id: number): StreetDoor | null {
	return streetDoorsOf(layout, id).find((d) => d.shop && d.street) ?? null;
}

function shopAt(building: number, door: StreetDoor, inward: number): Shop {
	const mx = (door.a[0] + door.b[0]) / 2;
	const mz = (door.a[1] + door.b[1]) / 2;
	const ol = Math.hypot(door.out[0], door.out[1]) || 1;
	const out = { x: door.out[0] / ol, z: door.out[1] / ol };
	return {
		building,
		door,
		at: { x: mx - out.x * inward, y: door.y0, z: mz - out.z * inward },
		out
	};
}

/**
 * Where the stereo and the record store are (#439): the stereo's shop a
 * building with a shop door, picked by the seed; the record store another,
 * kept `apart` from it by `spread`. The same for the same city; null if the
 * city has no two such shops far enough apart.
 */
export function cassetteSites(
	layout: CityLayout,
	t: CassetteTuning = CASSETTE
): CassetteSites | null {
	const known = sites.get(layout);
	if (known !== undefined) return known;
	const rnd = seeded(((layout.seed * 31 + 450) ^ 0x2545f491) >>> 0);
	const ids = layout.buildings.map((_, i) => i);
	const lot = (i: number): Rect => layout.buildings[i]!.lot;
	// A handful, spread out, so the first with a shop door is anywhere in the city.
	const first = (picks: number[]) => {
		for (const id of picks) {
			const door = shopDoor(layout, id);
			if (door) return { id, door };
		}
		return null;
	};
	// Rule 7: both reached on legs (city/reach), so a spare that is nearly empty can still finish.
	const legs = (i: number) => lotOnLegs(layout, lot(i));
	const stereo = first(spread(ids, lot, rnd, { spacing: 120, max: 12, where: legs }));
	let out: CassetteSites | null = null;
	if (stereo) {
		const store = first(
			spread(ids, lot, rnd, {
				spacing: 120,
				max: 12,
				where: legs,
				keepFrom: [{ area: lot(stereo.id), distance: t.apart }]
			})
		);
		if (store)
			out = {
				store: shopAt(store.id, store.door, t.tapeIn),
				stereo: shopAt(stereo.id, stereo.door, t.stereoIn)
			};
	}
	sites.set(layout, out);
	return out;
}
