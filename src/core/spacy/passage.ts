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
import { inSpacyHangar, type SpacyHangar } from '../city/spacyHangar';
import { doorBox, inPassage } from '../city/spacyPassage';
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

/** Idle at the street: no ride, the deck up, nobody inside (core/spacy/lift). */
const idle = (l: SpacyLift) => !l.inside && !l.ride && l.deck <= 0;

/** Whether the pilot at `at` stands near a passage's door. */
export function nearDoor(h: SpacyHangar, at: Vec3, t: PassageDoorTuning): boolean {
	const p = h.passage;
	if (!p) return false;
	const d = p.door.at;
	return Math.abs(at.y - d.y) < t.height && Math.hypot(at.x - d.x, at.z - d.z) < t.near;
}

/** Whether the pilot at `at` is in that hangar's instance: its passage past the door, or its hall and shaft. */
export function inHangarInstance(h: SpacyHangar, at: Vec3): boolean {
	return inPassage(h.passage, at) || inSpacyHangar(h, at);
}

/**
 * One fixed tick of the player's passage door (#1773), after the lift's
 * (`stepLifts`): `pilot` is their pilot's soles on foot, or null in the machine.
 * `spareAt` is the hangar an untouched spare waits in, if any (core/spacy/step).
 */
export function stepPassage(
	hangars: readonly SpacyHangar[],
	lift: SpacyLift,
	pilot: Vec3 | null,
	dtMs: number,
	t: PassageDoorTuning = PASSAGE_DOOR,
	spareAt: number | null = null
): SpacyLift {
	if (!hangars.length) return lift;
	let rec = lift;
	let open = false;
	if (pilot) {
		const at = hangars.findIndex((h) => nearDoor(h, pilot, t) || inHangarInstance(h, pilot));
		if (at >= 0 && at !== rec.hangar && idle(rec)) rec = { ...rec, hangar: at, heldMs: 0 };
		// The deck is down only for the untouched spare waiting in `spareAt` (#2159): no machine of theirs
		// is parked below, so the record may follow the pilot to another depot's door, deck up there.
		else if (at >= 0 && at !== rec.hangar && spareAt === rec.hangar && !rec.inside && !rec.ride)
			rec = { ...rec, hangar: at, deck: 0, door: 0, heldMs: 0, passage: 0 };
		const h = hangars[rec.hangar];
		if (h) {
			open = nearDoor(h, pilot, t);
			const inside = inHangarInstance(h, pilot);
			if (inside !== rec.inside) rec = { ...rec, inside };
		}
	}
	// In the machine with the deck up and still (or with no pilot at all, MIA): nobody of theirs is below.
	if (!pilot && rec.inside && !rec.ride && rec.deck <= 0) rec = { ...rec, inside: false };
	const was = rec.passage ?? 0;
	const passage = Math.min(1, Math.max(0, was + ((open ? 1 : -1) * dtMs) / t.doorMs));
	return passage === was && rec === lift ? lift : { ...rec, passage };
}

/** How open hangar `i`'s passage door is for this player: their record's hangar only. */
export function passageDoor(lift: SpacyLift | null | undefined, i: number): number {
	return lift && lift.hangar === i ? (lift.passage ?? 0) : 0;
}

/** The shut doors (as this player has them) within `reach` of `at`: boxes their pilot meets. */
export function passageDoorBoxes(
	hangars: readonly SpacyHangar[],
	lift: SpacyLift | null | undefined,
	at: Vec3,
	reach: number,
	t: PassageDoorTuning = PASSAGE_DOOR
): Box[] {
	const out: Box[] = [];
	hangars.forEach((h, i) => {
		const p = h.passage;
		if (!p || passageDoor(lift, i) > t.open) return;
		const d = p.door.at;
		if (Math.hypot(at.x - d.x, at.z - d.z) > reach + 2 || Math.abs(at.y - d.y) > 4) return;
		out.push(doorBox(p));
	});
	return out;
}
