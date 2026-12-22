// The record store's own two signs (#450), where they hang: the rose plate
// over the door, RECORDS & DISCS, and the lilac plaque beside it, DISCS (TAPES till #794).
// Drawn by render/city/cassetteView; placed here, engine-free, so a test can
// hold each to its building's face (#783).
//
// #783: the TAPES plaque was first a "pavement board": one flat quad 1.6 m out
// in front of the glass and a foot off the paving, with no legs, frame or
// bracket. From the street it read as a sign floating on the sidewalk,
// attached to nothing. It is mounted on the shopfront now, flat on the face
// beside the door at eye height, on whichever side of the door the face has
// room for it.
import { facetsOf, type Facet, type XZ } from '../city/stairFrame';
import type { CityLayout } from '../city/layout';
import type { Shop } from './sites';

/** One sign: a flat plate facing the shop's `out`, centred at (x, y, z), w by h. */
export interface StoreSign {
	readonly label: 'RECORDS & DISCS' | 'DISCS';
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly w: number;
	readonly h: number;
	/** Its band of the signs' texture (render/city/cassetteView drawSigns), v up. */
	readonly v0: number;
	readonly v1: number;
}

/** The signs' sizes and offsets (m). */
export const STORE_SIGN = {
	/** The plate over the door: its size, its height over the door's head, and how far it stands off the face. */
	plate: { w: 1.9, h: 0.95, over: 0.55, off: 0.12 },
	/** The plaque beside the door: its size, its centre's height over the floor, its gap to the doorway, and how far off the face. */
	plaque: { w: 1.3, h: 0.65, at: 1.6, gap: 0.3, off: 0.06 },
	/** Kept at least this far in from the face's ends. */
	margin: 0.2
} as const;

/** How far a sign may stand off its face and still sit on it (m): a fixing, no more. */
export const SIGN_OFF_FACE = 0.2;

const dot = (a: XZ, b: XZ) => a[0] * b[0] + a[1] * b[1];

/**
 * The face of the shop's building the door is in: a facet of the part its
 * floor stands in, facing the door's way, with the door's middle on its line
 * and within its ends. Null if none is (never seen).
 */
export function doorFace(
	layout: CityLayout,
	shop: Shop
): { facet: Facet; y0: number; y1: number } | null {
	const b = layout.buildings[shop.building];
	if (!b) return null;
	const { door, out } = shop;
	const mid: XZ = [(door.a[0] + door.b[0]) / 2, (door.a[1] + door.b[1]) / 2];
	for (const p of b.parts) {
		if (door.y0 < p.y0 - 1e-6 || door.y0 >= p.y1) continue;
		for (const f of facetsOf(p, () => false)) {
			if (dot(f.out, [out.x, out.z]) < 0.99) continue;
			const ab: XZ = [f.b[0] - f.a[0], f.b[1] - f.a[1]];
			const L = Math.hypot(ab[0], ab[1]);
			const rel: XZ = [mid[0] - f.a[0], mid[1] - f.a[1]];
			const t = dot(rel, ab) / L;
			if (Math.abs(dot(rel, f.out)) > 0.05 || t < 0 || t > L) continue;
			return { facet: f, y0: p.y0, y1: p.y1 };
		}
	}
	return null;
}

/** The record store's two signs, in world space. */
export function storeSigns(layout: CityLayout, store: Shop): StoreSign[] {
	const { door, out } = store;
	const S = STORE_SIGN;
	const mx = (door.a[0] + door.b[0]) / 2,
		mz = (door.a[1] + door.b[1]) / 2;
	const signs: StoreSign[] = [
		{
			label: 'RECORDS & DISCS',
			x: mx + out.x * S.plate.off,
			y: door.y1 + S.plate.over,
			z: mz + out.z * S.plate.off,
			w: S.plate.w,
			h: S.plate.h,
			v0: 0.5,
			v1: 1
		}
	];
	// The plaque: on the face beside the door, on the first side with room.
	const face = doorFace(layout, store);
	if (!face) return signs;
	const { a, b } = face.facet;
	const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
	const along: XZ = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
	const t = dot([mx - a[0], mz - a[1]], along);
	const halfDoor = Math.hypot(door.b[0] - door.a[0], door.b[1] - door.a[1]) / 2;
	const reach = halfDoor + S.plaque.gap + S.plaque.w / 2;
	// The side it always stood on (seen from the street, the door's left) first.
	const left = dot(along, [out.z, -out.x]) >= 0 ? 1 : -1;
	for (const side of [left, -left]) {
		const c = t + side * reach;
		if (c - S.plaque.w / 2 < S.margin || c + S.plaque.w / 2 > L - S.margin) continue;
		signs.push({
			label: 'DISCS',
			x: a[0] + along[0] * c + out.x * S.plaque.off,
			y: door.y0 + S.plaque.at,
			z: a[1] + along[1] * c + out.z * S.plaque.off,
			w: S.plaque.w,
			h: S.plaque.h,
			v0: 0,
			v1: 0.5
		});
		break;
	}
	return signs;
}
