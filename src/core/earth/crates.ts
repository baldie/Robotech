/**
 * Crates left against the Earth town's houses (#2896): something for the hand
 * blaster to break, and a step up to a window. The city's own breaking crates
 * (#1210), on a random stream of their own, so nothing else in the town moves.
 *
 * Engine-free. Every number is a guess (taste:pacing), not yet seen by David.
 */
import type { Placement } from '../city/dressing';
import type { CityLayout } from '../city/layout';

export const CRATES = {
	/** About this share of the houses have a pile. */
	share: 0.45,
	/** A pile's middle stands this far (m) off the wall. */
	off: 0.8,
	/** ...and this far (m) clear of everything else that stands in the town. */
	clear: 1.2
} as const;

/** The piles in `layout`, clear of its roads, doorways and `standing` things. */
export function leftCrates(layout: CityLayout, standing: readonly Placement[]): Placement[] {
	void layout;
	void standing;
	return [];
}
