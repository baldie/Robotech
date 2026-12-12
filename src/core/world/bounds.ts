import { clamp as clampTo, type Vec3 } from '../math';

/**
 * Where things may be (#971 S1, #967 §3A): the one answer per biome, so the
 * hold's walls, floor and ceiling are written once. The city's is the hold
 * (core/city/layout CITY) from its street to the girders' underside, its
 * window end at the frame's face; space has none yet (an outer leash is a
 * later slice).
 *
 * `r` is how far the thing reaches: a sphere's radius, or a shape's reach
 * along each axis (#721).
 */
export interface WorldBounds {
	/** Whether `p`, grown by `r`, is strictly inside: no wall, floor or ceiling can touch it. */
	inside(p: Vec3, r?: number | Vec3): boolean;
	/** `p` put back just inside by `r`, or `p` itself (the same object) when it already is. */
	clamp(p: Vec3, r?: number | Vec3): Vec3;
	/** The floor's height under (x, z). */
	floorAt(x: number, z: number): number;
	/** The ceiling's underside over (x, z). */
	ceilingAt(x: number, z: number): number;
	/**
	 * How far along from→to (0..1) a point stays `margin` inside. 1 when the
	 * whole segment does, 0 when `from` is already outside by the margin.
	 */
	castSegment(from: Vec3, to: Vec3, margin: number): number;
}

const reach = (r: number | Vec3 = 0): Vec3 => (typeof r === 'number' ? { x: r, y: r, z: r } : r);

/** Bounds that are the box min..max: the city's hold. */
export function boxBounds(min: Vec3, max: Vec3): WorldBounds {
	return {
		inside(p, r) {
			const e = reach(r);
			return (
				p.x > min.x + e.x &&
				p.x < max.x - e.x &&
				p.z > min.z + e.z &&
				p.z < max.z - e.z &&
				p.y > min.y + e.y &&
				p.y < max.y - e.y
			);
		},
		clamp(p, r) {
			const e = reach(r);
			const x = clampTo(p.x, min.x + e.x, max.x - e.x);
			const y = clampTo(p.y, min.y + e.y, max.y - e.y);
			const z = clampTo(p.z, min.z + e.z, max.z - e.z);
			return x === p.x && y === p.y && z === p.z ? p : { x, y, z };
		},
		floorAt: () => min.y,
		ceilingAt: () => max.y,
		castSegment(from, to, margin) {
			let t = 1;
			for (const a of ['x', 'y', 'z'] as const) {
				const lo = min[a] + margin;
				const hi = max[a] - margin;
				const p = from[a];
				if (p < lo || p > hi) return 0;
				const d = to[a] - p;
				if (d > 0 && p + d > hi) t = Math.min(t, (hi - p) / d);
				else if (d < 0 && p + d < lo) t = Math.min(t, (lo - p) / d);
			}
			return Math.max(0, t);
		}
	};
}

/** No bounds: space, until it has a leash. Everything is inside and nothing is clamped. */
export const OPEN_BOUNDS: WorldBounds = {
	inside: () => true,
	clamp: (p) => p,
	floorAt: () => -Infinity,
	ceilingAt: () => Infinity,
	castSegment: () => 1
};
