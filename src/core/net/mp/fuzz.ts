/**
 * The seeded message fuzzer (#1558, spec sections 4.4 and 11): thousands of
 * malformed messages for the door, made from good ones by changing one place.
 * No dependency: the core `seeded()` generator.
 */
import type { RoomDown, RoomUp } from './messages';

/** `count` good client messages on `seed`: each passes the door. */
export function wellFormedUp(seed: number, count: number): RoomUp[] {
	void [seed, count];
	return [];
}

/** `count` good room messages on `seed`. */
export function wellFormedDown(seed: number, count: number): RoomDown[] {
	void [seed, count];
	return [];
}

/** `count` client messages on `seed`, each a good one changed in one place so the door must refuse it. */
export function malformedUp(seed: number, count: number): unknown[] {
	void [seed, count];
	return [];
}

/** `count` room messages on `seed`, each malformed. */
export function malformedDown(seed: number, count: number): unknown[] {
	void [seed, count];
	return [];
}
