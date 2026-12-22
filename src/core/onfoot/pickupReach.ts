/**
 * Which pickups a body is in reach of (#361, #531): plain geometry, apart from
 * core/onfoot/protoculture so the step (core/run) reads it without the city's
 * placement code. Engine-free.
 */
import type { Pickup } from '../city/protoculture';

/** Metres on plan within which the pilot picks one up. */
export const REACH = 1;
/** And how far over or under the floor (m): the next floor's is not in reach. */
const SAME_FLOOR = 1.5;

/** Whether a pickup is in reach of feet at (x, y, z): near on plan, on their floor. */
export const inReach = (p: Pickup, x: number, y: number, z: number): boolean =>
	Math.abs(y - p.y) <= SAME_FLOOR && Math.hypot(x - p.x, z - p.z) <= REACH;

/**
 * Of the pickups out on rubble (#531; the run's, `Run.ruins`), those within
 * `reach` m on plan of (x, z), taken or not, nearest first.
 */
export const rubbleNear = (
	rubble: readonly Pickup[],
	x: number,
	z: number,
	reach: number
): Pickup[] =>
	rubble
		.map((p) => ({ p, d: Math.hypot(p.x - x, p.z - z) }))
		.filter(({ d }) => d <= reach)
		.sort((a, b) => a.d - b.d)
		.map(({ p }) => p);
