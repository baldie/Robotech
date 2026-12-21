// One landmark in each plaza, park and the square (#1045, the city upgrade's
// slice 2): River City's bandstand, rotunda, statue and ring sculpture.
// Engine-free, on a stream of its own, so nothing else the city places moves.
import { seeded } from '../breach/random';
import { itemSize, type ItemRef } from './kits';
import type { CityLayout, Rect } from './layout';
import { spread } from './placement';
import { parkPlan } from './parkPlan';

/** A place that gets a landmark: a plaza, a park, or the square where the avenue crosses the boulevard. */
export interface LandmarkPlace {
	readonly kind: 'plaza' | 'park' | 'square';
	readonly area: Rect;
}

/** What stands in each kind of place. Silhouettes guess (Taste.md, #1045). */
const BY_PLACE: Readonly<Record<LandmarkPlace['kind'], readonly ItemRef[]>> = {
	plaza: ['rcprops/statue', 'rcprops/bandstand'],
	park: ['rcprops/bandstand', 'rcprops/rotunda', 'rcprops/statue'],
	square: ['rcprops/ring']
};

/** Two landmarks stand at least this far apart, footprint to footprint (placement.ts spread). */
export const LANDMARK_SPACING = 60;
/** A landmark keeps this far in from its place's edge, past its own half-size, metres. */
const INSET = 4;
/** Tries per place to find a free spot. */
const TRIES = 24;

/** Every place that may get a landmark. */
export function landmarkPlaces(layout: CityLayout): LandmarkPlace[] {
	const out: LandmarkPlace[] = layout.open.map((o) => ({ kind: o.kind, area: o }));
	const sq = layout.square;
	if (sq) {
		const r = sq.radius;
		out.push({ kind: 'square', area: { x0: sq.x - r, x1: sq.x + r, z0: sq.z - r, z1: sq.z + r } });
	}
	return out;
}

export interface Landmark {
	readonly item: ItemRef;
	readonly x: number;
	readonly z: number;
	readonly yaw: number;
}

/**
 * The city's landmarks: spread over its places, one each, each where `fits`
 * says it may stand (the dressing's clearance and ground), or none for a
 * place with no room.
 */
export function landmarks(
	layout: CityLayout,
	fits: (item: ItemRef, x: number, z: number, yaw: number) => boolean
): Landmark[] {
	const rnd = seeded(layout.seed * 43 + 1045);
	const places = spread(landmarkPlaces(layout), (p) => p.area, rnd, {
		spacing: LANDMARK_SPACING
	});
	const out: Landmark[] = [];
	for (const place of places) {
		const list = BY_PLACE[place.kind];
		const item = list[Math.floor(rnd() * list.length)]!;
		const [w, , d] = itemSize(item);
		const half = Math.hypot(w, d) / 2 + INSET;
		const a = place.area;
		const spanX = a.x1 - a.x0 - 2 * half,
			spanZ = a.z1 - a.z0 - 2 * half;
		if (spanX < 0 || spanZ < 0) continue;
		// The middle first, then about it.
		for (let t = 0; t < TRIES; t++) {
			const k = t === 0 ? 0.5 : rnd();
			const m = t === 0 ? 0.5 : rnd();
			const x = a.x0 + half + k * spanX;
			const z = a.z0 + half + m * spanZ;
			const yaw = Math.round(rnd() * 4) * (Math.PI / 2);
			if (!fits(item, x, z, yaw)) continue;
			out.push({ item, x, z, yaw });
			break;
		}
	}
	// A laid-out park or plaza the spread passed over (#2274): its paths still
	// lead to something. One at its court's middle, not the nearest one's twin,
	// the larger first; after the spread, so none above moves.
	for (const place of landmarkPlaces(layout)) {
		const a = place.area;
		if (place.kind === 'square') continue;
		if (out.some((m) => m.x >= a.x0 && m.x <= a.x1 && m.z >= a.z0 && m.z <= a.z1)) continue;
		const plan = parkPlan(place.area, place.kind);
		if (!plan?.court) continue;
		const [x, z] = plan.centre;
		const nearest = [...out].sort(
			(a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z)
		)[0];
		const choices = [...BY_PLACE[place.kind]]
			.filter((item) => item !== nearest?.item)
			.sort((a, b) => itemSize(b)[0] - itemSize(a)[0]);
		const item = choices.find((i) => fits(i, x, z, 0));
		if (item) out.push({ item, x, z, yaw: 0 });
	}
	return out;
}
