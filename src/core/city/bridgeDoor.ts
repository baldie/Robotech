/**
 * Doors where the footbridges meet the buildings (#866). David, 2026-12-11:
 * "when adding connector bridges between buildings, provide doors to access
 * them". Before this, a bridge's end butted straight onto the window grid.
 *
 * At each end of every bridge, a framed door the bridge's width and a storey
 * tall, from the deck up to the next storey line, on the wall the bridge meets.
 * render/city/build draws it a little proud of the wall, so it covers the
 * windows the shader paints there: a jamb either side, a lintel over, two dark
 * leaves. The decks already sit on storey lines (levels.ts footbridges: every
 * terrace and deck rises a whole number of storeys), so a door's sill is a
 * floor of the building behind it.
 *
 * Each door is also an opening in its building's wall at that storey (#996,
 * core/city/openings): where the building has a floor there, its inside cuts
 * the doorway through, a shutter stands in it and the pilot walks out onto the
 * deck. The frame drawn here stays; the leaves are the shutter's then.
 *
 * Engine-free. Standard; `?bridgedoors=off` is the kill switch: the bridge
 * ends on the windows again. The look is a silhouettes guess, not yet seen by
 * David (Taste.md).
 */
import { corniceBottom } from './cornice';
import { CITY } from './layout';
import type { CityLayout, Part } from './layout';
import { wallTopAt } from './stairFrame';

/** The door's frame and leaves, metres. */
export const BRIDGE_DOOR = {
	/** Each jamb's width, beside the opening. */
	jamb: 0.35,
	/** The lintel's height, over the opening. */
	lintel: 0.4,
	/** How far the frame stands proud of the wall. */
	frameDepth: 0.3,
	/** How far the leaves stand proud of the wall: in from the frame. */
	leafDepth: 0.14,
	/** The seam between the two leaves. */
	seam: 0.1,
	/** Under the wall's top: the lintel never reaches a roof's edge (nor, on a capped part, the cornice: #1732). */
	topMargin: 0.2,
	/** An opening lower than this gets no door. */
	minOpening: 2.4
} as const;

/** Bridge doors (#866): standard, `?bridgedoors=off` the kill switch. */
export function pickBridgeDoors(search: string): boolean {
	const raw = new URLSearchParams(search).get('bridgedoors')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/** One door, at one end of a bridge. */
export interface BridgeDoor {
	/** Index into the layout's bridges. */
	readonly bridge: number;
	/** The building whose wall it is in, and that wall's part. */
	readonly building: number;
	readonly part: number;
	/** The bridge's axis: the door's wall is square to it, at `at` along it. */
	readonly axis: 'x' | 'z';
	readonly at: number;
	/** Which way along the axis the wall faces: out of it, onto the bridge. */
	readonly out: 1 | -1;
	/** The opening across the bridge: its width. */
	readonly a0: number;
	readonly a1: number;
	/** The opening's sill (the deck) and head. */
	readonly y0: number;
	readonly y1: number;
	/** The lintel's top. */
	readonly top: number;
}

/** Where a bridge's end butts a building's wall (#1531): the door's place, without its height. */
export type BridgeEnd = Omit<BridgeDoor, 'y1' | 'top'> & { readonly wall: Part };

/** bridgeEnds once per layout (#1919): every building's interior asks for it. */
const endsOf = new WeakMap<CityLayout, readonly BridgeEnd[]>();

/**
 * Every bridge's ends that meet a wall, both ends, door or none: the deck and
 * its rails stand flush against that wall there. Once per layout (#1919): each
 * end scans every building's parts, and every building's interior (`interiorOf`)
 * asked again, about a second of a city's build on a CI runner.
 */
export function bridgeEnds(layout: CityLayout): readonly BridgeEnd[] {
	const got = endsOf.get(layout);
	if (got) return got;
	const out: BridgeEnd[] = [];
	const { jamb } = BRIDGE_DOOR;
	(layout.bridges ?? []).forEach((b, i) => {
		const alongZ = b.axis === 'z';
		const [a0, a1] = alongZ ? [b.x0, b.x1] : [b.z0, b.z1];
		const ends: [number, 1 | -1][] = alongZ
			? [
					[b.z0, 1],
					[b.z1, -1]
				]
			: [
					[b.x0, 1],
					[b.x1, -1]
				];
		for (const [at, dir] of ends) {
			const found = wallFor(layout, b.axis, at, dir, a0 - jamb, a1 + jamb, b.y);
			if (!found) continue;
			out.push({
				bridge: i,
				building: found.building,
				part: found.part,
				wall: found.wall,
				axis: b.axis,
				at,
				out: dir,
				a0,
				a1,
				y0: b.y
			});
		}
	});
	endsOf.set(layout, out);
	return out;
}

/** Every bridge's doors, both ends; none at an end with no wall to take one. */
export function bridgeDoors(layout: CityLayout): BridgeDoor[] {
	const out: BridgeDoor[] = [];
	const { jamb, lintel, topMargin, minOpening } = BRIDGE_DOOR;
	for (const e of bridgeEnds(layout)) {
		const { wall, ...end } = e;
		const alongZ = e.axis === 'z';
		const [c0, c1] = [e.a0 - jamb, e.a1 + jamb];
		// A wedge's wall drops with its roof: under the lower of the door's two edges.
		const edge = (c: number) => (alongZ ? wallTopAt(wall, c, e.at) : wallTopAt(wall, e.at, c));
		// And under the cornice (#1732): on a top storey it buried the lintel and the opening's head.
		const cap = corniceBottom(wall) ?? Infinity;
		const top = Math.min(e.y0 + CITY.floor, Math.min(edge(c0), edge(c1)) - topMargin, cap);
		const y1 = top - lintel;
		if (y1 - e.y0 < minOpening) continue;
		out.push({ ...end, y1, top });
	}
	return out;
}

/**
 * The flat wall facing `dir` along `axis` at `at`, across [c0, c1], standing
 * at height `y`: a box part's face, or a flush cylinder's flat side.
 */
function wallFor(
	layout: CityLayout,
	axis: 'x' | 'z',
	at: number,
	dir: 1 | -1,
	c0: number,
	c1: number,
	y: number
): { wall: Part; building: number; part: number } | null {
	for (const [building, b] of layout.buildings.entries())
		for (const [part, p] of b.parts.entries()) {
			if (p.shape === 'cylinder' && !p.flush) continue;
			const face = axis === 'z' ? (dir > 0 ? p.z1 : p.z0) : dir > 0 ? p.x1 : p.x0;
			if (Math.abs(face - at) > 0.01) continue;
			const [p0, p1] = axis === 'z' ? [p.x0, p.x1] : [p.z0, p.z1];
			if (p0 > c0 + 0.01 || p1 < c1 - 0.01) continue;
			if (p.y0 > y + 0.01 || p.y1 <= y) continue;
			return { wall: p, building, part };
		}
	return null;
}
