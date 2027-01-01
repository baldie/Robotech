import { topOn, type Box } from './proxy';
import { reachOf } from './reach';

/**
 * The floor under a point, from above (#1039): the highest top of `boxes`
 * over (x, z) that is at or below `y`, or -Infinity when there is none. A
 * point inside a box finds nothing of that box, so a probe a step over the
 * feet finds the tread it is on, never the riser in front of it. Upright
 * boxes and boxes turned about +y only (#795), a wedge's slant where it
 * stands (#793), nothing over an angled corner's cut (#3353); any other turn by its world-aligned reach, generous.
 *
 * The one floor query: the pilot's feet (core/onfoot/pilot), every height
 * over the ground (core/gear heightAbove) and the glass's falling shards
 * and flakes (core/city/glass) all read it.
 */
export function floorBelow(boxes: readonly Box[], x: number, y: number, z: number): number {
	let best = -Infinity;
	for (const b of boxes) {
		// Each box's reach and turn worked out once (#795, collision/reach).
		const r = reachOf(b);
		const dx = x - b.center.x,
			dz = z - b.center.z;
		// Outside its reach on plan (and a hair) is outside the box, whichever way it turns.
		if (Math.abs(dx) > r.x + 1e-6 || Math.abs(dz) > r.z + 1e-6) continue;
		let top: number;
		if (r.yaw) {
			// Turned about +y only: the point's offset in the box's own frame.
			const lx = dx * r.yaw.cos - dz * r.yaw.sin;
			const lz = dx * r.yaw.sin + dz * r.yaw.cos;
			if (Math.abs(lx) > b.half.x || Math.abs(lz) > b.half.z) continue;
			// Under a slanted roof (#793), the slant where it stands.
			const cut = topOn(b, lx, lz);
			if (cut === null) continue;
			top = b.center.y + cut;
		} else top = b.center.y + r.y;
		if (y < top) continue;
		if (top > best) best = top;
	}
	return best;
}

/** Grid cell (m) of a `FloorIndex`. */
const CELL = 8;
/**
 * Boxes covering more plan (m²) than this go on the always-list rather than the grid: the hold's slabs.
 * By area, not length: every query reads that list, and a city's 69 long kerbs were most of its cost (#4268).
 */
const HUGE = 400 * 400;

/** `floorBelow` over a fixed set of boxes, bucketed on a grid so a query reads only its cell's. */
export interface FloorIndex {
	/** The floor under (x, z) at or below `y`: `floorBelow` over the boxes. */
	below(x: number, y: number, z: number): number;
}

/**
 * A grid over `boxes` for `floorBelow` (#1039): the same answer, read from
 * the boxes whose reach covers the query's cell and the huge ones. For a set
 * read many times a frame (every falling shard), where the pilot's own set
 * is already cut to its reach (core/onfoot/world).
 */
export function floorIndex(boxes: readonly Box[]): FloorIndex {
	const always: Box[] = [];
	const grid = new Map<number, Box[]>();
	const key = (cx: number, cz: number) => (cx + 32768) * 65536 + (cz + 32768);
	for (const b of boxes) {
		const r = reachOf(b);
		if (4 * r.x * r.z > HUGE) {
			always.push(b);
			continue;
		}
		const x0 = Math.floor((b.center.x - r.x - 1e-6) / CELL),
			x1 = Math.floor((b.center.x + r.x + 1e-6) / CELL);
		const z0 = Math.floor((b.center.z - r.z - 1e-6) / CELL),
			z1 = Math.floor((b.center.z + r.z + 1e-6) / CELL);
		for (let cx = x0; cx <= x1; cx++)
			for (let cz = z0; cz <= z1; cz++) {
				const k = key(cx, cz);
				let cell = grid.get(k);
				if (!cell) grid.set(k, (cell = []));
				cell.push(b);
			}
	}
	const none: Box[] = [];
	return {
		below(x, y, z) {
			const cell = grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? none;
			return Math.max(floorBelow(cell, x, y, z), floorBelow(always, x, y, z));
		}
	};
}
