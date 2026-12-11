// Where Minmei's cassette is (#450, #439): the record store and the stereo's
// electronics shop. Apart from core/cassette/cassette so the boot (core/run)
// never pulls in the city's interiors: only the city's chunk places them.
//
// Each is a shop that reads as what it is (David, #655): Minmei's disc lies
// in a shop whose sign says RECORDS (or MUSIC), the boombox stands in one
// whose sign says RADIO (or ELECTRONICS), and each rests on a desk inside the
// door (OWN_DESK, drawn by render/city/cassetteView).
//
// The desk is brought in, not one of the shop's own: in 40 cities not one
// desk or table on a shop's floor had a bare top (the office pack's groups
// set screens, papers and phones on every one), and the pack keeps its own
// origins (tools/assets/kits `origin: 'pack'`), so a spot among them cannot
// be trusted (a first try put the disc under a laptop riser).
import { seeded } from '../breach/random';
import type { CityLayout, Rect, Sign } from '../city/layout';
import { streetDoorsOf, type StreetDoor } from '../city/interior';
import { itemSize, type ItemRef } from '../city/kits';
import { spread } from '../city/placement';
import { lotOnLegs } from '../city/reach';
import type { Vec3 } from '../math';
import { CASSETTE, type CassetteTuning } from './cassette';

/** The signs a record store goes by (#655): RECORDS is one of the city's shop signs. */
export const STORE_SIGNS: readonly string[] = ['RECORDS', 'MUSIC'];
/** The signs the stereo's shop goes by (#655): RADIO is one of the city's shop signs. */
export const STEREO_SIGNS: readonly string[] = ['RADIO', 'ELECTRONICS'];

/** The desk each rests on (the office pack's, #317), and its top over the floor (m). */
export const OWN_DESK: ItemRef = 'office/desk';
export const OWN_DESK_TOP = itemSize(OWN_DESK)[1];

/** One of the two shops: its building, its door, and the spot inside. */
export interface Shop {
	readonly building: number;
	readonly door: StreetDoor;
	/**
	 * Where the desk stands and the tape or the stereo rests on it: x and z
	 * their middle, y the shop's floor (the pilot's feet reach it from there).
	 * The model rests `top` over it.
	 */
	readonly at: Vec3;
	/** Unit, on plan, out of the door to the street. */
	readonly out: { readonly x: number; readonly z: number };
	/** The sign over its shopfront that says what it is (STORE_SIGNS, STEREO_SIGNS); null if the city had none to give. */
	readonly sign: string | null;
	/** Metres over the floor the model rests: the desk's top. */
	readonly top: number;
	/** The desk's facing and the model's about +y (radians, 0 = +z): out of the door. */
	readonly yaw: number;
}

export interface CassetteSites {
	readonly store: Shop;
	readonly stereo: Shop;
}

const sites = new WeakMap<CityLayout, CassetteSites | null>();

/** Say these are `layout`'s shops, as they were on the layout it was made from (#784). */
export function rememberSites(layout: CityLayout, found: CassetteSites): void {
	sites.set(layout, found);
}

/** The shopfront signs over building `id` that read one of `kinds`. */
function signsOf(layout: CityLayout, id: number, kinds: readonly string[]): Sign[] {
	return layout.signs.filter((s) => !s.roof && s.building === id && kinds.includes(s.label));
}

/**
 * A building's shop door on the street, or null. Plans its ground floor (a
 * few ms). With `kinds`, only a door in a shopfront whose sign reads one of
 * them, the nearest to that sign: the door you find under it.
 */
function shopDoor(
	layout: CityLayout,
	id: number,
	kinds: readonly string[] | null
): { door: StreetDoor; sign: string | null } | null {
	const doors = streetDoorsOf(layout, id).filter((d) => d.shop && d.street);
	if (!kinds) return doors[0] ? { door: doors[0], sign: null } : null;
	let best: { door: StreetDoor; sign: string; d: number } | null = null;
	for (const s of signsOf(layout, id, kinds)) {
		// The sign's facing on plan: yaw 0 faces +z.
		const fx = Math.sin(s.yaw),
			fz = Math.cos(s.yaw);
		for (const door of doors) {
			const ol = Math.hypot(door.out[0], door.out[1]) || 1;
			if ((door.out[0] * fx + door.out[1] * fz) / ol < 0.9) continue;
			const d = Math.hypot((door.a[0] + door.b[0]) / 2 - s.x, (door.a[1] + door.b[1]) / 2 - s.z);
			if (!best || d < best.d) best = { door, sign: s.label, d };
		}
	}
	return best && { door: best.door, sign: best.sign };
}

function shopAt(
	building: number,
	{ door, sign }: { door: StreetDoor; sign: string | null },
	inward: number
): Shop {
	const mx = (door.a[0] + door.b[0]) / 2;
	const mz = (door.a[1] + door.b[1]) / 2;
	const ol = Math.hypot(door.out[0], door.out[1]) || 1;
	const out = { x: door.out[0] / ol, z: door.out[1] / ol };
	return {
		building,
		door,
		at: { x: mx - out.x * inward, y: door.y0, z: mz - out.z * inward },
		out,
		sign,
		top: OWN_DESK_TOP,
		yaw: Math.atan2(out.x, out.z)
	};
}

/**
 * Where the stereo and the record store are (#439, #655): the stereo's shop
 * a building whose shopfront sign reads RADIO or ELECTRONICS, picked by the
 * seed; the record store another, under a RECORDS or MUSIC sign, kept
 * `apart` from it by `spread`. A city with no such pair (none seen yet: a
 * city has thirty-odd of each sign) falls back to any two shop doors far
 * enough apart. The same for the same city; null if it has no two shops far
 * enough apart at all.
 */
export function cassetteSites(
	layout: CityLayout,
	t: CassetteTuning = CASSETTE
): CassetteSites | null {
	const known = sites.get(layout);
	if (known !== undefined) return known;
	const out = pickSites(layout, t, true) ?? pickSites(layout, t, false);
	sites.set(layout, out);
	return out;
}

function pickSites(layout: CityLayout, t: CassetteTuning, signed: boolean): CassetteSites | null {
	const rnd = seeded(((layout.seed * 31 + 450) ^ 0x2545f491) >>> 0);
	const ids = layout.buildings.map((_, i) => i);
	const lot = (i: number): Rect => layout.buildings[i]!.lot;
	const storeKinds = signed ? STORE_SIGNS : null;
	const stereoKinds = signed ? STEREO_SIGNS : null;
	const under = (kinds: readonly string[] | null) => {
		if (!kinds) return () => true;
		const signedIds = new Set(
			layout.signs.filter((s) => !s.roof && kinds.includes(s.label)).map((s) => s.building)
		);
		return (i: number) => signedIds.has(i);
	};
	// A handful, spread out, so the first with a shop door is anywhere in the city.
	const first = (picks: number[], kinds: readonly string[] | null) => {
		for (const id of picks) {
			const found = shopDoor(layout, id, kinds);
			if (found) return { id, found };
		}
		return null;
	};
	// Rule 7: both reached on legs (city/reach), so a spare that is nearly empty can still finish.
	const legs = (i: number) => lotOnLegs(layout, lot(i));
	const stereoSign = under(stereoKinds);
	const storeSign = under(storeKinds);
	const stereo = first(
		spread(ids, lot, rnd, { spacing: 120, max: 12, where: (i) => stereoSign(i) && legs(i) }),
		stereoKinds
	);
	if (!stereo) return null;
	const store = first(
		spread(ids, lot, rnd, {
			spacing: 120,
			max: 12,
			where: (i) => storeSign(i) && legs(i),
			keepFrom: [{ area: lot(stereo.id), distance: t.apart }]
		}),
		storeKinds
	);
	if (!store) return null;
	return {
		store: shopAt(store.id, store.found, t.tapeIn),
		stereo: shopAt(stereo.id, stereo.found, t.stereoIn)
	};
}
