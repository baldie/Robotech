/**
 * Openings in a wall at a storey (#996). David, on a footbridge seen from
 * inside: "we still need workable doors that open up onto the catwalks between
 * buildings ... the player can see the catwalk, but there is no door to get
 * out onto it."
 *
 * One rule for anything that joins a building at a storey rather than at the
 * street: a rectangle on one flat wall of one part, its sill on a storey line.
 * Every footbridge end is one today (core/city/bridgeDoor, #866); a tram
 * station, a sky lobby or a roof exit that meets a wall would be another
 * source feeding the same list. The inside (core/city/interior) reads the
 * list: where the building has a floor on that storey line, it cuts the
 * doorway through that floor's outer wall, keeps the floor in front of it
 * clear of columns and partitions, and lists it among the building's doors,
 * so the shutter (#420, #529), the facade's cut (#410) and the door seen from
 * afar (#923) all come to it as they come to a street door.
 *
 * Engine-free and cheap: the bridges' doors, once per layout.
 */
import { BRIDGE_DOOR, bridgeDoors } from './bridgeDoor';
import type { CityLayout } from './layout';
import { takesOpening, type Facet, type Rect, type XZ } from './stairFrame';

/** One opening: a doorway in a building part's flat wall, from a storey line up. */
export interface StoreyOpening {
	/** The building and the part whose wall it is in. */
	readonly building: number;
	readonly part: number;
	/** The wall is square to this axis, at `at` along it, facing `out` along it. */
	readonly axis: 'x' | 'z';
	readonly at: number;
	readonly out: 1 | -1;
	/** Across the wall: the doorway's two sides. */
	readonly a0: number;
	readonly a1: number;
	/** Its sill, on a storey line (world y), and its head. */
	readonly y0: number;
	readonly y1: number;
	/** What it opens onto. */
	readonly onto: { readonly kind: 'bridge'; readonly index: number };
}

/**
 * How deep into the floor the way from an opening is kept clear (m): no
 * column, partition or furniture between its doorway and this far in.
 */
export const OPENING_APPROACH = 3;

const cache = new WeakMap<CityLayout, readonly StoreyOpening[]>();

/**
 * Every opening in the city, once per layout: each footbridge's two ends
 * (#866) where the wall can take one (`takesOpening`: flat across the door and
 * its frame, a floor behind it on the deck's storey line). Every bridge of a
 * city laid with `landings` (the standard) passes at both ends.
 */
export function storeyOpenings(layout: CityLayout): readonly StoreyOpening[] {
	let list = cache.get(layout);
	if (!list) {
		const { jamb } = BRIDGE_DOOR;
		list = bridgeDoors(layout)
			.filter((d) =>
				takesOpening(
					layout.buildings[d.building]!,
					d.part,
					d.axis,
					d.at,
					d.out,
					d.a0 - jamb,
					d.a1 + jamb,
					d.y0
				)
			)
			.map((d) => ({
				building: d.building,
				part: d.part,
				axis: d.axis,
				at: d.at,
				out: d.out,
				a0: d.a0,
				a1: d.a1,
				y0: d.y0,
				y1: d.y1,
				onto: { kind: 'bridge', index: d.bridge } as const
			}));
		cache.set(layout, list);
	}
	return list;
}

/** A building's openings. */
export function openingsOf(layout: CityLayout, id: number): StoreyOpening[] {
	return storeyOpenings(layout).filter((o) => o.building === id);
}

/** The opening's outward normal on plan. */
export function openingOut(o: Pick<StoreyOpening, 'axis' | 'out'>): XZ {
	return o.axis === 'x' ? [o.out, 0] : [0, o.out];
}

/** The opening's two sides on its wall's plane, as world points. */
export function openingSides(o: StoreyOpening): [XZ, XZ] {
	return o.axis === 'x'
		? [
				[o.at, o.a0],
				[o.at, o.a1]
			]
		: [
				[o.a0, o.at],
				[o.a1, o.at]
			];
}

/**
 * Where the opening falls on facet `f`, in metres along it from `a`, or null
 * if `f` is not the wall it is in (another plane, facing another way, or too
 * short to hold it).
 */
export function openingOnFacet(
	o: Pick<StoreyOpening, 'axis' | 'out' | 'at' | 'a0' | 'a1'>,
	f: Facet
): { u0: number; u1: number } | null {
	const [nx, nz] = openingOut(o);
	if (Math.abs(f.out[0] - nx) > 1e-6 || Math.abs(f.out[1] - nz) > 1e-6) return null;
	const plane = o.axis === 'x' ? f.a[0] : f.a[1];
	if (Math.abs(plane - o.at) > 0.01) return null;
	const across = (p: XZ) => (o.axis === 'x' ? p[1] : p[0]);
	const fa = across(f.a),
		fb = across(f.b);
	const dir = Math.sign(fb - fa);
	const l = Math.abs(fb - fa);
	const m0 = (o.a0 - fa) * dir,
		m1 = (o.a1 - fa) * dir;
	const u0 = Math.min(m0, m1),
		u1 = Math.max(m0, m1);
	if (u0 < -0.01 || u1 > l + 0.01) return null;
	return { u0, u1 };
}

/** The floor kept clear in front of an opening: its width, OPENING_APPROACH deep, inside the wall. */
export function openingApproach(o: StoreyOpening, depth = OPENING_APPROACH): Rect {
	const lo = Math.min(o.at, o.at - o.out * depth),
		hi = Math.max(o.at, o.at - o.out * depth);
	return o.axis === 'x'
		? { x0: lo, x1: hi, z0: o.a0, z1: o.a1 }
		: { x0: o.a0, x1: o.a1, z0: lo, z1: hi };
}
