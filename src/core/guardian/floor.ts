/**
 * The city's floor (#902): nothing that stands ever ends up under it.
 *
 * The street is the top of one slab, 60 m thick (core/city/biome holdSlabs).
 * Guardian finds its ground with a probe a step over its soles, and a probe
 * inside a box finds nothing of that box (gear heightAbove), so soles that
 * start more than a step under the street fell out of the hold. A fighter
 * pressing transform less than a Guardian's leg length over the street did
 * exactly that: the pivot stays where the fighter was and the legs unfold
 * under the road. `GuardianWorld.floor` keeps the probe from ever starting
 * under the floor (the fix); `floorSpot` is the backstop core/run uses if a
 * machine is found under it anyway: the nearest spot where the whole machine
 * stands clear of every building, never inside one.
 *
 * Engine-free.
 */
import type { Box } from '../collision/proxy';
import { rotateVector } from '../math';

/** The street's top in the hold: the floor slab's (core/city/biome holdSlabs). */
export const CITY_FLOOR = 0;

/**
 * The floor under (x, z) for a thing whose pivot is at y (#671): the street
 * everywhere but over the tunnel, where it is the ramp or the tunnel's road
 * (core/city/tunnel tunnelFloor). A number is a flat floor.
 */
export type Floor = number | ((x: number, z: number, y: number) => number);

/** `floor`'s height under (x, z) for a pivot at y. */
export function floorAt(floor: Floor, x: number, z: number, y: number): number {
	return typeof floor === 'number' ? floor : floor(x, z, y);
}

/** How far (m) the soles may sit under the floor before the backstop moves the machine. */
export const FLOOR_SLACK = 0.5;

/** Ring spacing (m) of the search for open ground, and how far it looks. */
const RING = 4;
const FARTHEST = 400;

/** A box's half extents along the world axes (exact for axis-aligned boxes, generous for turned ones). */
function extent(b: Box) {
	const along = (axis: { x: number; y: number; z: number }) => {
		const v = rotateVector(b.orientation, axis);
		return { x: Math.abs(v.x), y: Math.abs(v.y), z: Math.abs(v.z) };
	};
	const ax = along({ x: b.half.x, y: 0, z: 0 });
	const ay = along({ x: 0, y: b.half.y, z: 0 });
	const az = along({ x: 0, y: 0, z: b.half.z });
	return { x: ax.x + ay.x + az.x, y: ax.y + ay.y + az.y, z: ax.z + ay.z + az.z };
}

/** Soles this low are under the floor. */
export function underFloor(soles: number, floor: number): boolean {
	return soles < floor - FLOOR_SLACK;
}

/**
 * The nearest point to (x, z) where a machine `height` tall, its legs
 * reaching `reach` out from the pivot, stands on the floor with nothing in
 * the way: no box rising more than `step` over the floor overlaps that column
 * (kerbs, lawns and the median are a step; a building, a wall, a car is not).
 * Rings outward `RING` m apart; null if nothing within `FARTHEST` m is open.
 */
export function floorSpot(
	boxes: readonly Box[],
	x: number,
	z: number,
	floor: number,
	step: number,
	height: number,
	reach: number
): { x: number; z: number } | null {
	const lo = floor + step;
	const hi = floor + height;
	const room = FARTHEST + reach;
	const near: { x0: number; x1: number; z0: number; z1: number }[] = [];
	for (const b of boxes) {
		const e = extent(b);
		if (b.center.y + e.y <= lo || b.center.y - e.y >= hi) continue;
		const x0 = b.center.x - e.x,
			x1 = b.center.x + e.x,
			z0 = b.center.z - e.z,
			z1 = b.center.z + e.z;
		if (x1 < x - room || x0 > x + room || z1 < z - room || z0 > z + room) continue;
		near.push({ x0, x1, z0, z1 });
	}
	const open = (px: number, pz: number) =>
		!near.some(
			(b) => px + reach > b.x0 && px - reach < b.x1 && pz + reach > b.z0 && pz - reach < b.z1
		);
	if (open(x, z)) return { x, z };
	for (let r = RING; r <= FARTHEST; r += RING) {
		const n = Math.ceil((2 * Math.PI * r) / RING);
		let best: { x: number; z: number } | null = null;
		for (let i = 0; i < n && !best; i++) {
			const a = (i / n) * 2 * Math.PI;
			const px = x + r * Math.cos(a),
				pz = z + r * Math.sin(a);
			if (open(px, pz)) best = { x: px, z: pz };
		}
		if (best) return best;
	}
	return null;
}

/** How far (m) the legs reach out from the pivot, seen from above: guardian FOOT_RADIUS (that module loads lazily). */
export const LEG_REACH = 3.5;
