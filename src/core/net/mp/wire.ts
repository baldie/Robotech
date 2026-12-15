/**
 * The room's door (#1556, spec section 4.4): the hands-only wire record, its
 * clamps, and the deep check every message passes before the room reads it.
 *
 * The wire type is its own interface, not `InputIntent` with fields hidden, so
 * a field added to the intent later does not reach the wire by accident:
 * `INTENT_SORT` and `FOOT_SORT` name every field of the page's intents and say
 * where it goes, and a test fails on a field neither names.
 */
import type { InputIntent } from '../../input/intent';
import type { FootIntent } from '../../onfoot';
import type { InputRecord } from '../messages';
import type { RoomDown, RoomUp, WireRecord } from './messages';

/**
 * Where a field of the page's intent goes: on the wire (`hands`), computed by
 * whoever steps the record (`derived`), or kept on the page's own record until
 * phase 4a moves it into the step (`page`).
 */
export type Sort = 'hands' | 'derived' | 'page';

// Stub (#1556, test first): sorted partly.
export const INTENT_SORT: Readonly<Partial<Record<keyof Required<InputIntent>, Sort>>> = {
	pitch: 'hands',
	yaw: 'hands',
	roll: 'hands',
	throttle: 'hands',
	boost: 'hands',
	ground: 'hands',
	hop: 'hands',
	crouch: 'hands'
};

export const FOOT_SORT: Readonly<Partial<Record<keyof Required<FootIntent>, Sort>>> = {
	forward: 'hands',
	right: 'hands',
	turn: 'hands',
	tilt: 'hands',
	sprint: 'hands',
	jump: 'hands',
	crouch: 'hands',
	use: 'hands',
	radar: 'hands',
	warp: 'page',
	ride: 'page'
};

/**
 * The pilot's look a step, either way: half a turn. Not a stick axis (the
 * look adds up mouse and thumb travel with no ceiling), so only a guard
 * against nonsense, set where no real device reaches it.
 */
export const LOOK_STEP_LIMIT = Math.PI;
/** How long a name may be on the wire, before cleaning cuts it to 16. */
export const NAME_WIRE_MAX = 64;
/** Records in one `input` message. */
export const RECORDS_MAX = 6;

/** The page's record as the room takes it: what the hands did, the aim as a point. */
export function toWire(record: InputRecord): WireRecord {
	// Stub (#1556, test first).
	void record;
	return {
		tick: -1,
		presses: [],
		stick: null,
		held: { fire: false, exitHeld: false, look: 0, aim: null }
	};
}

/** Every axis into its range: sticks to [-1, 1], the throttle to [0, 1], the look to half a turn. */
export function clampWire(record: WireRecord): WireRecord {
	// Stub (#1556, test first).
	return { ...record, tick: -1 };
}

/** True when `x` is a well-formed client message: every number finite, every string and list bounded. */
export function isRoomUp(x: unknown): x is RoomUp {
	// Stub (#1556, test first).
	void x;
	return true;
}

/** True when `x` is a well-formed room message. */
export function isRoomDown(x: unknown): x is RoomDown {
	// Stub (#1556, test first).
	void x;
	return true;
}
