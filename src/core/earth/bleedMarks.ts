/**
 * What the Invid bleed (#3236, ./bleed), as marks on the ground in the bullet
 * holes' own pool (gun/holes), so they cost nothing the holes did not: flat, inked
 * and neon green (render/holeView). They hold and fade as the holes do.
 *
 * A mark lies on the ground under it, never on a car or a wall: on paving it is kept
 * on its slab, and on a dune it lies along the slope.
 *
 * Taste call (taste:materials): every number a guess, not yet seen by David.
 */
import type { ScorchSurfaces } from '../exhaust/scorch';
import type { HolePool } from '../gun/holes';
import type { Bled } from './bleed';

/** Half-sizes (m), and how far from under its middle each may fall. */
export const GOO = {
	/** `size` for the lightest hit, and `more` by the root of the health it took. */
	splash: { size: 0.6, more: 0.45, off: [0.5, 1.9] },
	drip: { size: 0.5, off: [0, 0.35] },
	pool: { size: 2.3, off: [0, 0] }
} as const;

/** The ground as drawn, at (x, z) (m): its top, and the open land's alone (0 where that is flat). */
export interface Ground {
	top(x: number, z: number): number;
	land(x: number, z: number): number;
}

/** Lays all of `bled`. A stub: none yet. */
export function layBleed(
	_pool: HolePool,
	_surfaces: ScorchSurfaces,
	_ground: Ground,
	_bled: readonly Bled[],
	_now: number
): number {
	return 0;
}
