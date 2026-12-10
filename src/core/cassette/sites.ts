// Where Minmei's cassette is (#450, #439): the record store and the stereo's
// electronics shop. Apart from core/cassette/cassette so the boot (core/run)
// never pulls in the city's interiors: only the city's chunk places them.
//
// Each is a shop that reads as what it is (David, #655): Minmei's disc lies
// in a shop whose sign says RECORDS (or MUSIC), the boombox stands in one
// whose sign says RADIO (or ELECTRONICS), and each rests on a desk or table
// in the shop when there is one with room on it, on a desk brought in
// (OWN_DESK) inside the door when there is not.
import { seeded } from '../breach/random';
import type { CityLayout, Rect, Sign } from '../city/layout';
import {
	interiorFor,
	streetDoorsOf,
	type Interior,
	type StreetDoor,
	type XZ
} from '../city/interior';
import { itemSize, type ItemRef } from '../city/kits';
import { overlaps, type Footprint } from '../city/office';
import { spread } from '../city/placement';
import { lotOnLegs } from '../city/reach';
import { officeFloor } from '../city/wreck';
import type { Placement } from '../city/dressing';
import type { Vec3 } from '../math';
import { CASSETTE, type CassetteTuning } from './cassette';

/** The signs a record store goes by (#655): RECORDS is one of the city's shop signs. */
export const STORE_SIGNS: readonly string[] = ['RECORDS', 'MUSIC'];
/** The signs the stereo's shop goes by (#655): RADIO is one of the city's shop signs. */
export const STEREO_SIGNS: readonly string[] = ['RADIO', 'ELECTRONICS'];

/** The models that rest on a shop's furniture: the disc, and the boombox. */
export const TAPE_ITEM: ItemRef = 'tape/tape';
export const BOOMBOX_ITEM: ItemRef = 'boombox/boombox';

/**
 * Furniture with a flat top at its kit height (`itemSize`'s) something can
 * be set on: the office pack's desks and tables (#317). Not the booth and
 * corner desks (their height is the screen round them) nor the information
 * counter (its height is the raised ledge).
 */
export const SURFACES: ReadonlySet<ItemRef> = new Set<ItemRef>([
	'office/desk',
	'office/desk-wide',
	'office/table-square',
	'office/table-long',
	'office/table-high',
	'office/table-low'
]);

/**
 * The desk brought in when the shop has none with room (render/city/cassetteView
 * draws it, inside the door), and its top (m).
 */
export const OWN_DESK: ItemRef = 'office/desk';
export const OWN_DESK_TOP = itemSize(OWN_DESK)[1];

/** One of the two shops: its building, its door, and the spot inside. */
export interface Shop {
	readonly building: number;
	readonly door: StreetDoor;
	/**
	 * Where the tape lies, or the stereo stands: x and z its middle, y the
	 * shop's floor (the pilot's feet reach it from there). The model rests
	 * `top` over it.
	 */
	readonly at: Vec3;
	/** Unit, on plan, out of the door to the street. */
	readonly out: { readonly x: number; readonly z: number };
	/** The sign over its shopfront that says what it is (STORE_SIGNS, STEREO_SIGNS); null if the city had none to give. */
	readonly sign: string | null;
	/** What it rests on: one of the shop's own SURFACES, or null for a desk brought in (OWN_DESK). */
	readonly desk: ItemRef | null;
	/** Metres over the floor the model rests: the desk's top. */
	readonly top: number;
	/** Its facing about +y (radians, 0 = +z): square to the desk, its front toward the door. */
	readonly yaw: number;
}

export interface CassetteSites {
	readonly store: Shop;
	readonly stereo: Shop;
}

export interface SiteOptions {
	/** Office interiors (#317, standard) furnish the shops: their desks may hold the tape and the stereo. */
	readonly offices?: boolean;
}

const cache = new WeakMap<CityLayout, Map<boolean, CassetteSites | null>>();

/** On plan, a sign's outward facing: yaw 0 faces +z. */
const facing = (s: Sign): XZ => [Math.sin(s.yaw), Math.cos(s.yaw)];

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
		const [fx, fz] = facing(s);
		for (const door of doors) {
			const ol = Math.hypot(door.out[0], door.out[1]) || 1;
			if ((door.out[0] * fx + door.out[1] * fz) / ol < 0.9) continue;
			const d = Math.hypot((door.a[0] + door.b[0]) / 2 - s.x, (door.a[1] + door.b[1]) / 2 - s.z);
			if (!best || d < best.d) best = { door, sign: s.label, d };
		}
	}
	return best && { door: best.door, sign: best.sign };
}

const sub = (a: XZ, b: XZ): XZ => [a[0] - b[0], a[1] - b[1]];
const cross = (a: XZ, b: XZ) => a[0] * b[1] - a[1] * b[0];

/** Do segments p-q and a-b cross? */
function crosses(p: XZ, q: XZ, a: XZ, b: XZ): boolean {
	const r = sub(q, p),
		s = sub(b, a);
	const den = cross(r, s);
	if (Math.abs(den) < 1e-9) return false;
	const t = cross(sub(a, p), s) / den,
		u = cross(sub(a, p), r) / den;
	return t > 0 && t < 1 && u > 0 && u < 1;
}

/** A placement's plan footprint, grown by `m`. */
function footprintOf(p: Placement, m = 0): Footprint {
	const [w, , d] = itemSize(p.item);
	return {
		c: [p.x, p.z],
		u: [Math.cos(p.yaw), -Math.sin(p.yaw)],
		hw: (w * p.scale) / 2 + m,
		hd: (d * p.scale) / 2 + m
	};
}

/** Metres: the farthest from the door a desk is looked for, and the clear room round a model on it. */
const DESK_NEAR = 9;
const CLEAR = 0.03;
/** ...and the room kept round it from what is already on the desk, so it reads on its own (m). */
const KEEP_OFF = 0.05;
/** The pilot's body on plan (m): what a spot to stand on keeps clear of furniture. */
const BODY = 0.35;

/**
 * Where the model `item` rests in the shop behind `door`: on the nearest of
 * the ground floor's SURFACES the door sees (no wall between) with room on
 * its top for it, square to the desk and its front toward the door, where a
 * pilot can stand within reach of it. Null when the shop has none.
 */
function onDesk(
	inside: Interior,
	door: StreetDoor,
	item: ItemRef,
	furniture: readonly Placement[],
	t: CassetteTuning
): { x: number; z: number; top: number; yaw: number; desk: ItemRef } | null {
	const floor = inside.floors[0];
	if (!floor || Math.abs(floor.y - door.y0) > 0.5) return null;
	const ol = Math.hypot(door.out[0], door.out[1]) || 1;
	const out: XZ = [door.out[0] / ol, door.out[1] / ol];
	const mid: XZ = [(door.a[0] + door.b[0]) / 2, (door.a[1] + door.b[1]) / 2];
	const inDoor: XZ = [mid[0] - out[0], mid[1] - out[1]];
	const walls: [XZ, XZ][] = [
		...floor.walls.map((w): [XZ, XZ] => [w.a, w.b]),
		...floor.perimeter.map((w): [XZ, XZ] => [w.a, w.b])
	];
	const seen = (a: XZ, b: XZ) => !walls.some(([p, q]) => crosses(a, b, p, q));
	const standing = furniture.filter(
		(p) => p.y - floor.y < 0.3 && !p.item.startsWith('office/wall-')
	);
	const [iw, ih, id] = itemSize(item);
	const desks = furniture
		.filter((p) => SURFACES.has(p.item) && Math.abs(p.y - floor.y) < 0.05 && p.scale === 1)
		.map((p) => ({ p, d: Math.hypot(p.x - inDoor[0], p.z - inDoor[1]) }))
		.filter(({ d }) => d <= DESK_NEAR)
		.sort((a, b) => a.d - b.d);
	for (const { p } of desks) {
		if (!seen(inDoor, [p.x, p.z])) continue;
		const [w, top, d] = itemSize(p.item);
		if (w < iw + 2 * CLEAR || d < id + 2 * CLEAR) continue;
		const ux: XZ = [Math.cos(p.yaw), -Math.sin(p.yaw)];
		const uz: XZ = [Math.sin(p.yaw), Math.cos(p.yaw)];
		// What is on its top already (screens, papers, a phone): the model keeps off them.
		const onTop = furniture.filter(
			(q) =>
				q !== p &&
				q.y > floor.y + top - 0.1 &&
				q.y < floor.y + top + ih + 0.1 &&
				overlaps(footprintOf(p), footprintOf(q))
		);
		// Its front to the door: the desk's own facing, or turned about.
		const toDoor = uz[0] * (inDoor[0] - p.x) + uz[1] * (inDoor[1] - p.z) >= 0 ? 0 : Math.PI;
		const spanX = (w - iw) / 2 - CLEAR,
			spanZ = (d - id) / 2 - CLEAR;
		// Offsets on the top, the middle first.
		const steps = (span: number) => {
			const o = [0];
			for (let s = 0.1; s <= span + 1e-9; s += 0.1) o.push(s, -s);
			return o;
		};
		const spots: XZ[] = [];
		for (const a of steps(spanX)) for (const b of steps(spanZ)) spots.push([a, b]);
		spots.sort((m, n) => Math.hypot(...m) - Math.hypot(...n));
		for (const [a, b] of spots) {
			const c: XZ = [p.x + ux[0] * a + uz[0] * b, p.z + ux[1] * a + uz[1] * b];
			const fp: Footprint = { c, u: ux, hw: iw / 2, hd: id / 2 };
			if (onTop.some((q) => overlaps(fp, footprintOf(q), KEEP_OFF))) continue;
			if (!reachable(c, inDoor, standing, seen, t)) break;
			return { x: c[0], z: c[1], top, yaw: p.yaw + toDoor, desk: p.item };
		}
	}
	return null;
}

/**
 * A pilot can stand within reach of `c`: a spot clear of the floor's
 * furniture that the door sees, past the walls and the furniture alike.
 */
function reachable(
	c: XZ,
	inDoor: XZ,
	standing: readonly Placement[],
	seen: (a: XZ, b: XZ) => boolean,
	t: CassetteTuning
): boolean {
	const boxes = standing.map((p) => footprintOf(p, BODY));
	const inBox = (q: XZ) => boxes.some((f) => overlaps({ c: q, u: [1, 0], hw: 0, hd: 0 }, f));
	const clearWay = (a: XZ, b: XZ) => {
		const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.2));
		for (let i = 0; i <= n; i++)
			if (inBox([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n])) return false;
		return true;
	};
	for (const r of [0.8, 1.2, 1.6, t.reach - 0.3])
		for (let k = 0; k < 16; k++) {
			const a = (k / 16) * Math.PI * 2;
			const q: XZ = [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r];
			if (seen(inDoor, q) && clearWay(inDoor, q)) return true;
		}
	return false;
}

function shopAt(
	layout: CityLayout,
	building: number,
	found: { door: StreetDoor; sign: string | null },
	item: ItemRef,
	inward: number,
	offices: boolean,
	t: CassetteTuning
): Shop {
	const { door, sign } = found;
	const mx = (door.a[0] + door.b[0]) / 2;
	const mz = (door.a[1] + door.b[1]) / 2;
	const ol = Math.hypot(door.out[0], door.out[1]) || 1;
	const out = { x: door.out[0] / ol, z: door.out[1] / ol };
	const base = { building, door, out, sign };
	const inside = offices ? interiorFor(layout, building) : null;
	const desk = inside && onDesk(inside, door, item, officeFloor(inside, 0, false), t);
	if (desk)
		return {
			...base,
			at: { x: desk.x, y: door.y0, z: desk.z },
			desk: desk.desk,
			top: desk.top,
			yaw: desk.yaw
		};
	return {
		...base,
		at: { x: mx - out.x * inward, y: door.y0, z: mz - out.z * inward },
		desk: null,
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
	t: CassetteTuning = CASSETTE,
	{ offices = true }: SiteOptions = {}
): CassetteSites | null {
	const known = cache.get(layout)?.get(offices);
	if (known !== undefined) return known;
	const out = pickSites(layout, t, true, offices) ?? pickSites(layout, t, false, offices);
	const byOffices = cache.get(layout) ?? new Map<boolean, CassetteSites | null>();
	byOffices.set(offices, out);
	cache.set(layout, byOffices);
	return out;
}

function pickSites(
	layout: CityLayout,
	t: CassetteTuning,
	signed: boolean,
	offices: boolean
): CassetteSites | null {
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
		store: shopAt(layout, store.id, store.found, TAPE_ITEM, t.tapeIn, offices, t),
		stereo: shopAt(layout, stereo.id, stereo.found, BOOMBOX_ITEM, t.stereoIn, offices, t)
	};
}
