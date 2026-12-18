/**
 * The passage's door (#1773), each player's own, on their lift record (#1771:
 * the hangar's moving parts live on the player's record). David, 2026-12-16:
 * "It has a door that behaves similar to the lift only opening for the
 * current player."
 *
 * - It slides open as the player's pilot comes near it on foot (`near` of its
 *   middle, about the room's floor) and shuts once they are away: behind them
 *   on the way down, behind them on the way back up. Never for a machine.
 * - It has no red state: it opens whatever is outside, so a pilot below can
 *   always get out and the spare (#1774) is always reachable.
 * - The door is the instance's boundary. Past its threshold (core/city/
 *   spacyPassage inPassage) or in the hall, the player is in that hangar's
 *   instance (`SpacyLift.inside`); on foot anywhere else, they are not. The
 *   lift's ride sets and clears the same field (core/spacy/lift).
 * - The record is the lift of one hangar at a time. At another depot's door it
 *   moves there only while the lift stands idle at the street; with the deck
 *   down elsewhere (the machine parked in that hall) this door stays shut.
 * - A door not open past `open` for this player is a box their pilot meets
 *   (`passageDoorBoxes`). Every other player's door, theirs alone, is drawn
 *   shut on this player's screen (render reads only this record).
 *
 * Press-free: no entry in PRESSES. Engine-free and pure: the sim clock only.
 * Every number is a pacing guess (Taste.md), not yet seen by David.
 */
import type { Box } from '../collision/proxy';
import type { Vec3 } from '../math';
import type { SpacyHangar } from '../city/spacyHangar';
import type { SpacyLift } from './lift';

export const PASSAGE_DOOR = {
	/** The leaf slides open or shut over this, ms: a heavy door. */
	doorMs: 900,
	/** It opens for a pilot this close to its middle on plan, m, about the room's floor. */
	near: 3.5,
	/** And this close in height to its foot, m. */
	height: 2,
	/** Open past this, the leaf leaves room to pass: less, it is a box. */
	open: 0.6
} as const;

export type PassageDoorTuning = typeof PASSAGE_DOOR;

/** Whether the pilot at `at` is in that hangar's instance. Stub. */
export function inHangarInstance(h: SpacyHangar, at: Vec3): boolean {
	void [h, at];
	return false;
}

/** One fixed tick of the player's passage door (#1773). Stub: the code commit steps it. */
export function stepPassage(
	hangars: readonly SpacyHangar[],
	lift: SpacyLift,
	pilot: Vec3 | null,
	dtMs: number,
	t: PassageDoorTuning = PASSAGE_DOOR
): SpacyLift {
	void [hangars, pilot, dtMs, t];
	return lift;
}

/** How open hangar `i`'s passage door is for this player. Stub. */
export function passageDoor(lift: SpacyLift | null | undefined, i: number): number {
	void [lift, i];
	return 0;
}

/** The shut doors within `reach` of `at`. Stub. */
export function passageDoorBoxes(
	hangars: readonly SpacyHangar[],
	lift: SpacyLift | null | undefined,
	at: Vec3,
	reach: number,
	t: PassageDoorTuning = PASSAGE_DOOR
): Box[] {
	void [hangars, lift, at, reach, t];
	return [];
}
