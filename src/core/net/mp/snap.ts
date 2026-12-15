/**
 * The snapshot, packed (#1556, spec section 4.5): the room's tick, then each
 * posed seat's id, its pose's tick, position and orientation, as one list of
 * numbers.
 */
import type { Snap } from './messages';

export function encodeSnap(snap: Snap): number[] {
	// Stub (#1556, test first).
	void snap;
	return [];
}

/** The snapshot back, or null for a list that is not one. */
export function decodeSnap(data: readonly number[]): Snap | null {
	// Stub (#1556, test first).
	void data;
	return null;
}
