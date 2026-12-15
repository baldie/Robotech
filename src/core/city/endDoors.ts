/**
 * Closed doors where the roads meet the hold's walls (#863). David,
 * 2026-12-11: "show a closed industrial door at the edge of highways that
 * connect to the end walls. this is to indicate its a deadend, only because of
 * the evacuation configuration the city is now in".
 *
 * Every road that runs into a wall of the hold ends at a sealed passage, not at
 * bare plating: both ends of the elevated highway (the -x end wall and the long
 * wall it crosses the city to), and every street and avenue that runs out to
 * the -x end wall. A heavy bulkhead in the hull's own panel language: a
 * plated jamb either side, a lintel over, two shut leaves the road's width,
 * ribbed, a hazard band at their foot. Closed and solid: it collides like the
 * wall (core/city/biome cityProxies), and nothing opens.
 *
 * Placement reads the roads (the highway's spans, the streets, the ways) and
 * the hold's walls (holdDress holdWalls), so when #672 bends the walls the
 * doors follow them.
 *
 * Engine-free. render/city/build draws each door into the city's own tiles:
 * no draw call of its own. Standard; `?enddoors=off` is the kill switch.
 * The look is a silhouettes / colour-lighting guess, not yet seen by David
 * (Taste.md).
 */
import type { Extent, WallRun } from './holdDress';
import type { CityLayout } from './layout';
import { groundAt } from './levels';

/** Guesses, not yet seen by David (Taste.md: silhouettes, colour-lighting). */
export const END_DOOR = {
	/** Each jamb's width, beside the opening. */
	jamb: 1.8,
	/** The lintel's height, over the leaves. */
	lintel: 2.4,
	/** How far the jambs and lintel stand proud of the wall. */
	frameDepth: 1.1,
	/** How far the leaves stand proud of the wall: set back in the frame. */
	leafDepth: 0.5,
	/** A rib across the leaves: its height, how far it stands off them, and its spacing. */
	rib: 0.4,
	ribDepth: 0.22,
	ribEvery: 3.4,
	/** The hazard band along the leaves' foot. */
	band: 1.4,
	/** The highway's leaves over its deck: its traffic's clearance and a little. */
	deckClear: 12,
	/** A street's leaves over the road. */
	streetClear: 16,
	/** A road's end lies within this of a wall's face to meet it. */
	reach: 3
} as const;

/** End doors (#863): standard, `?enddoors=off` the kill switch. */
export function pickEndDoors(search: string): boolean {
	const raw = new URLSearchParams(search).get('enddoors')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/** One closed door, set into a wall where a road ends. */
export interface EndDoor {
	readonly road: 'highway' | 'street' | 'way';
	/** Index into the walls it was planned on (holdWalls()). */
	readonly wall: number;
	/** The opening's centre, metres along the wall. */
	readonly s: number;
	/** Half the opening's width along the wall: the road's, kerb to kerb (barrier to barrier on the deck). */
	readonly half: number;
	/** The sill (the road's surface) and the leaves' top. */
	readonly y0: number;
	readonly y1: number;
	/** How far below the sill the jambs reach: under the highway's deck, none on the ground. */
	readonly foot: number;
}

const along = (w: WallRun, x: number, z: number) =>
	(x - w.a.x) * w.along.x + (z - w.a.z) * w.along.z;
const off = (w: WallRun, x: number, z: number) =>
	(x - w.a.x) * w.inward.x + (z - w.a.z) * w.inward.z;

/** The wall a road's end at (x, z) meets, or -1: within `reach` of its face, inside its length. */
function wallAt(walls: readonly WallRun[], x: number, z: number, half: number): number {
	return walls.findIndex((w) => {
		const s = along(w, x, z);
		return (
			Math.abs(off(w, x, z)) <= END_DOOR.reach && s - half >= -0.5 && s + half <= w.length + 0.5
		);
	});
}

/**
 * Every road end at a wall of `walls`: the highway's at any wall, a street's
 * or way's at the end wall. One door per road end, in the order found.
 */
export function endDoors(layout: CityLayout, walls: readonly WallRun[]): EndDoor[] {
	const out: EndDoor[] = [];
	const hw = layout.highway;
	if (hw && hw.spans.length) {
		const ends = [
			{ s: hw.spans[0]!, k: -0.5 },
			{ s: hw.spans[hw.spans.length - 1]!, k: 0.5 }
		];
		for (const { s, k } of ends) {
			const x = s.x + Math.sin(s.yaw) * s.length * k;
			const z = s.z + Math.cos(s.yaw) * s.length * k;
			const half = hw.width / 2;
			const wall = wallAt(walls, x, z, half);
			if (wall < 0) continue;
			out.push({
				road: 'highway',
				wall,
				s: along(walls[wall]!, x, z),
				half,
				y0: hw.y,
				y1: hw.y + END_DOOR.deckClear,
				foot: hw.depth + 0.6
			});
		}
	}
	const end = walls.findIndex((w) => w.name === 'end');
	const street = (road: EndDoor['road'], x: number, z: number, half: number) => {
		if (end < 0) return;
		const w = walls[end]!;
		if (Math.abs(off(w, x, z)) > END_DOOR.reach) return;
		const s = along(w, x, z);
		if (s - half < -0.5 || s + half > w.length + 0.5) return;
		const p = { x: x + w.inward.x * 3, z: z + w.inward.z * 3 };
		const y0 = groundAt(layout, p.x, p.z);
		// Two roads whose openings meet (the avenue beside a street) share one wide door.
		const gap = 2 * END_DOOR.jamb + 2;
		const i = out.findIndex(
			(o) =>
				o.road !== 'highway' &&
				o.wall === end &&
				o.y0 === y0 &&
				Math.abs(o.s - s) < o.half + half + gap
		);
		if (i >= 0) {
			const o = out[i]!;
			const lo = Math.min(o.s - o.half, s - half),
				hi = Math.max(o.s + o.half, s + half);
			out[i] = { ...o, s: (lo + hi) / 2, half: (hi - lo) / 2 };
			return;
		}
		out.push({ road, wall: end, s, half, y0, y1: y0 + END_DOOR.streetClear, foot: 0 });
	};
	for (const st of layout.streets) {
		if (st.axis !== 'x') continue;
		street('street', st.from, st.at, st.width / 2);
		street('street', st.to, st.at, st.width / 2);
	}
	if (end >= 0)
		for (const way of layout.ways ?? []) {
			const p = way.path;
			if (p.length < 2) continue;
			for (const [a, b] of [
				[p[0]!, p[1]!],
				[p[p.length - 1]!, p[p.length - 2]!]
			] as const) {
				// A road that meets the wall at a slant cuts a wider opening in it.
				const dx = a.x - b.x,
					dz = a.z - b.z;
				const len = Math.hypot(dx, dz) || 1;
				const w = walls[end]!;
				const square = Math.abs((dx * w.inward.x + dz * w.inward.z) / len);
				if (square < 0.3) continue;
				street('way', a.x, a.z, way.width / 2 / square);
			}
		}
	return out;
}

/** World (x, z) of a point `s` along `w` and `d` off its face. */
function at(w: WallRun, s: number, d: number) {
	return { x: w.a.x + w.along.x * s + w.inward.x * d, z: w.a.z + w.along.z * s + w.inward.z * d };
}

function extent(w: WallRun, s0: number, s1: number, y0: number, y1: number, d: number): Extent {
	const p = at(w, s0, 0),
		q = at(w, s1, d);
	return {
		x0: Math.min(p.x, q.x),
		x1: Math.max(p.x, q.x),
		y0,
		y1,
		z0: Math.min(p.z, q.z),
		z1: Math.max(p.z, q.z)
	};
}

/** The frame's outer edges along the wall: a jamb either side, cut short at the wall's ends (a corner). */
export function frameOf(w: WallRun, d: EndDoor): { a0: number; a1: number } {
	return {
		a0: Math.max(0, d.s - d.half - END_DOOR.jamb),
		a1: Math.min(w.length, d.s + d.half + END_DOOR.jamb)
	};
}

/** A door's solid boxes, as drawn: its jambs and lintel at the frame's depth, its leaves at theirs. */
export function endDoorSolids(walls: readonly WallRun[], doors: readonly EndDoor[]): Extent[] {
	const { lintel, frameDepth, leafDepth, ribDepth } = END_DOOR;
	const out: Extent[] = [];
	for (const d of doors) {
		const w = walls[d.wall]!;
		const lo = d.y0 - d.foot;
		const { a0, a1 } = frameOf(w, d);
		if (a0 < d.s - d.half) out.push(extent(w, a0, d.s - d.half, lo, d.y1, frameDepth));
		if (a1 > d.s + d.half) out.push(extent(w, d.s + d.half, a1, lo, d.y1, frameDepth));
		out.push(extent(w, a0, a1, d.y1, d.y1 + lintel, frameDepth));
		out.push(extent(w, d.s - d.half, d.s + d.half, d.y0, d.y1, leafDepth + ribDepth));
	}
	return out;
}
