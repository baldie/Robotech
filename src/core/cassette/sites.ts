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
import {
	CITY,
	drawnLabel,
	WINDOW_DEPTH,
	type CityLayout,
	type Rect,
	type Sign
} from '../city/layout';
import { streetDoorsOf, type StreetDoor } from '../city/interior';
import { itemSize, type ItemRef } from '../city/kits';
import { spread } from '../city/placement';
import { lotOnLegs } from '../city/reach';
import { rotateVector, type Vec3 } from '../math';
import type { Box } from '../collision/proxy';
import { CASSETTE, type CassetteTuning } from './cassette';

/** The signs a record store goes by (#655): RECORDS is one of the city's shop signs. */
export const STORE_SIGNS: readonly string[] = ['RECORDS', 'MUSIC'];
/** The signs the stereo's shop goes by (#655): RADIO is one of the city's shop signs. */
export const STEREO_SIGNS: readonly string[] = ['RADIO', 'ELECTRONICS'];

/** The desk each rests on (the office pack's, #317), and its top over the floor (m). */
export const OWN_DESK: ItemRef = 'office/desk';
export const OWN_DESK_TOP = itemSize(OWN_DESK)[1];

/** One of the shops (a record store or a radio shop): its building, its door, and the spot inside. */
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

/**
 * Every record store and radio shop this city (#1482): `CASSETTE.shops` of
 * each, each record store with one of Minmei's discs, each radio shop with a
 * boombox, spread across the city. Any disc plays in any boombox. Fewer only
 * in a city that has not the shops to give (none seen yet).
 */
export interface CassetteSites {
	readonly stores: readonly Shop[];
	readonly stereos: readonly Shop[];
}

/** Every shop of both kinds: the record stores, then the radio shops. */
export const allShops = (s: CassetteSites): readonly Shop[] => [...s.stores, ...s.stereos];

const sites = new WeakMap<CityLayout, CassetteSites | null>();

/** Say these are `layout`'s shops, as they were on the layout it was made from (#784). */
export function rememberSites(layout: CityLayout, found: CassetteSites): void {
	sites.set(layout, found);
}

/** The shopfront signs over building `id` that read one of `kinds`. */
function signsOf(layout: CityLayout, id: number, kinds: readonly string[]): Sign[] {
	return layout.signs.filter((s) => !s.roof && s.building === id && kinds.includes(drawnLabel(s)));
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
			if (!best || d < best.d) best = { door, sign: drawnLabel(s), d };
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
 * Where the radio shops and the record stores are (#439, #655, #1482): each
 * radio shop a building whose shopfront sign reads RADIO or ELECTRONICS, each
 * record store one under a RECORDS or MUSIC sign, picked by the seed. No two
 * radio shops within `spacing` of each other, no two record stores, and no
 * record store within `apart` of a radio shop (`spread`), so the three of
 * each sit in different parts of the city and the song is a choice of route.
 * A city without such shops (none seen yet: a city has thirty-odd of each
 * sign) falls back to any shop doors so spread. The same for the same city,
 * so a death keeps them and a fresh game (a new city seed) moves them; null
 * if it has not one of each at all.
 */
export function cassetteSites(
	layout: CityLayout,
	t: CassetteTuning = CASSETTE
): CassetteSites | null {
	const known = sites.get(layout);
	if (known !== undefined) return known;
	const full = (s: CassetteSites | null) =>
		!!s && s.stores.length >= t.shops && s.stereos.length >= t.shops;
	// Under their signs, at the spacing, then a little closer (SPACING_STEPS), before any shop door.
	let best: CassetteSites | null = null;
	for (const k of SPACING_STEPS) {
		const signed = pickSites(layout, { ...t, spacing: t.spacing * k, apart: t.apart * k }, true);
		if (full(signed)) {
			best = signed;
			break;
		}
		best ??= signed;
	}
	const out = full(best) ? best : (pickSites(layout, t, false) ?? best);
	sites.set(layout, out);
	return out;
}

/** A city whose signed shops cannot keep the spacing tries again this much of it (#1482). */
export const SPACING_STEPS = [1, 0.8, 0.6] as const;

function pickSites(layout: CityLayout, t: CassetteTuning, signed: boolean): CassetteSites | null {
	const rnd = seeded(((layout.seed * 31 + 450) ^ 0x2545f491) >>> 0);
	// In the seed's order (#1482): `spread` hands its picks back in this order and
	// the first with a door is taken, so building order would crowd them to one end.
	const ids = layout.buildings.map((_, i) => i);
	for (let i = ids.length - 1; i > 0; i--) {
		const j = Math.floor(rnd() * (i + 1));
		[ids[i], ids[j]] = [ids[j]!, ids[i]!];
	}
	const lot = (i: number): Rect => layout.buildings[i]!.lot;
	const storeKinds = signed ? STORE_SIGNS : null;
	const stereoKinds = signed ? STEREO_SIGNS : null;
	const under = (kinds: readonly string[] | null) => {
		if (!kinds) return () => true;
		const signedIds = new Set(
			layout.signs.filter((s) => !s.roof && kinds.includes(drawnLabel(s))).map((s) => s.building)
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
	// Rule 7: every one reached on legs (city/reach), so a spare that is nearly empty can still finish.
	const legs = (i: number) => lotOnLegs(layout, lot(i));
	const stereoSign = under(stereoKinds);
	const storeSign = under(storeKinds);
	type Found = { id: number; found: { door: StreetDoor; sign: string | null } };
	const stereos: Found[] = [];
	const stores: Found[] = [];
	const away = (from: readonly Found[], distance: number) =>
		from.map((f) => ({ area: lot(f.id), distance }));
	// The radio shops first, each `spacing` from the others...
	for (let k = 0; k < t.shops; k++) {
		const next = first(
			spread(ids, lot, rnd, {
				spacing: 120,
				max: 12,
				where: (i) => stereoSign(i) && legs(i),
				keepFrom: away(stereos, t.spacing)
			}),
			stereoKinds
		);
		if (!next) break;
		stereos.push(next);
	}
	if (!stereos.length) return null;
	// ...then the record stores, each `spacing` from the others and `apart` from every radio shop.
	for (let k = 0; k < t.shops; k++) {
		const next = first(
			spread(ids, lot, rnd, {
				spacing: 120,
				max: 12,
				where: (i) => storeSign(i) && legs(i),
				keepFrom: [...away(stores, t.spacing), ...away(stereos, t.apart)]
			}),
			storeKinds
		);
		if (!next) break;
		stores.push(next);
	}
	if (!stores.length) return null;
	return {
		stores: stores.map((s) => shopAt(s.id, s.found, t.tapeIn)),
		stereos: stereos.map((s) => shopAt(s.id, s.found, t.stereoIn))
	};
}

/** How many standing spots before the stereo holdSpots finds: a wave is three at most. */
export const HOLD_SPOTS = 6;

/** Whether a column `r` round (x, z), from `y0` up `tall` metres, misses box `b`. */
function columnClear(b: Box, x: number, z: number, y0: number, tall: number, r: number): boolean {
	const q = b.orientation;
	const inv = { x: -q.x, y: -q.y, z: -q.z, w: q.w };
	// Its height, whatever way it is turned: the corners' reach up and down.
	const up = rotateVector(q, { x: 0, y: 1, z: 0 });
	const ax = rotateVector(q, { x: 1, y: 0, z: 0 });
	const az = rotateVector(q, { x: 0, y: 0, z: 1 });
	const h = Math.abs(ax.y) * b.half.x + Math.abs(up.y) * b.half.y + Math.abs(az.y) * b.half.z;
	if (b.center.y + h <= y0 || b.center.y - h >= y0 + tall) return true;
	// On plan, in the box's own frame: the nearest of it to the column's axis.
	const l = rotateVector(inv, { x: x - b.center.x, y: 0, z: z - b.center.z });
	const dx = Math.max(0, Math.abs(l.x) - b.half.x);
	const dz = Math.max(0, Math.abs(l.z) - b.half.z);
	return Math.hypot(dx, dz) >= r;
}

/**
 * Where the song's held Zentraedi stand (#786): on the street before
 * `stereo`'s shop, best first, their soles on the street (y 0, as guide/roam has them).
 * The best is `holdOut` out from its door; the rest go along the street from
 * it, then a little nearer the far kerb or the shop, `holdSpread` apart. Each
 * keeps `holdClear` of ground round it, `holdTall` high, clear of every one of
 * `solids` (the city's boxes: buildings, cars, posts, gantries, decks; not the
 * hold's slabs) and of the others, inside the hold. At most HOLD_SPOTS; none
 * if no ground near the door is clear (then cassette holdPoint).
 */
export function holdSpots(
	stereo: Shop,
	solids: readonly Box[],
	t: CassetteTuning = CASSETTE
): Vec3[] {
	const { door, out } = stereo;
	const mx = (door.a[0] + door.b[0]) / 2;
	const mz = (door.a[1] + door.b[1]) / 2;
	// The street, where guide/roam keeps a walker's soles (the shop's floor is a kerb higher).
	const y = 0;
	const r = t.holdClear;
	// Only the boxes near the shop's front matter.
	const reach = t.holdOut + 6 * t.holdSpread;
	const near = solids.filter(
		(b) =>
			Math.hypot(b.center.x - mx, b.center.z - mz) <=
			reach + Math.hypot(b.half.x, b.half.y, b.half.z)
	);
	const inside = (x: number, z: number) =>
		x > CITY.x0 + r && x < CITY.x1 - WINDOW_DEPTH - r && z > CITY.z0 + r && z < CITY.z1 - r;
	const candidates: { at: Vec3; cost: number }[] = [];
	const quarter = t.holdSpread / 4;
	for (let o = -8; o <= 8; o++) {
		const outward = t.holdOut + o * (quarter / 2);
		if (outward < r) continue;
		for (let a = -24; a <= 24; a++) {
			const along = a * quarter;
			const x = mx + out.x * outward - out.z * along;
			const z = mz + out.z * outward + out.x * along;
			// Along the street is cheap; off its middle, toward a kerb, dearer.
			candidates.push({ at: { x, y, z }, cost: Math.abs(along) + 3 * Math.abs(o * (quarter / 2)) });
		}
	}
	candidates.sort((p, q) => p.cost - q.cost);
	const spots: Vec3[] = [];
	for (const { at } of candidates) {
		if (spots.length >= HOLD_SPOTS) break;
		if (!inside(at.x, at.z)) continue;
		if (spots.some((p) => Math.hypot(p.x - at.x, p.z - at.z) < t.holdSpread)) continue;
		if (!near.every((b) => columnClear(b, at.x, at.z, y + 0.05, t.holdTall, r))) continue;
		spots.push(at);
	}
	return spots;
}
