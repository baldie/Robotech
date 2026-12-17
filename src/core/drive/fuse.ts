/**
 * A car that runs out of health burns before it blows (#1853). Typed stubs:
 * the tests come first (the TDD gate, #1557); the rule lands in the next commit.
 */
import type { Vec3 } from '../math';

export const CAR_FUSE = {
	/** Ms of the run's clock an emptied car burns before it blows. */
	ms: 5000
} as const;

/** A lit fuse: the car blows when the run's clock reaches `until` (ms). */
export interface Fuse {
	readonly until: number;
}

/** What a car carries of its fire: lit and burning, or blown. */
export interface CarFire {
	readonly burning?: Fuse;
	readonly blown?: true;
}

/** A car that blew this step: which, and where it stood. */
export interface CarBlew {
	readonly id: number;
	readonly at: Vec3;
}
