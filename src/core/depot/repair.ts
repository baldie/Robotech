/**
 * Repair (#446, the roguelike loop, PR #429's design note). Hull damage
 * (#441) stays until it is repaired (David chose repair over healing between
 * waves). To repair:
 *
 * - get out, go on foot to a UN Spacy depot (core/depot/depots) and take a
 *   toolkit from the rack before its doors: the context press (the Get out
 *   slot, #222). It is carried where it can be seen, never in a menu;
 * - back at the Veritech, hold the context button while a plain radial fills,
 *   out in the open the whole time. Letting go stops the fill where it is;
 *   holding again carries on from there;
 * - when it fills, one toolkit repairs all the damage (David), and the #441
 *   warning signs (alarm, sparks, smoke) clear with the hits.
 *
 * A pilot carries one toolkit at most. A depot that has fallen (#454) has no
 * rack: it is gone for the run. A spare Veritech (#451) comes up without one.
 *
 * Off unless Options > Experimental > Repair (`?repair=on`). Engine-free: the
 * run (core/run) keeps a `Repair` and asks `repairOffer` what a press does.
 * `holdMs` is a pacing guess, not yet seen by David (Taste.md).
 */
import type { Vec3 } from '../math';

export const REPAIR = {
	/** How long the hold takes, ms: long enough to be tense, never a wait. A guess. */
	holdMs: 5000,
	/** On foot within this on plan (m) of a rack, the press takes a toolkit... */
	rackReach: 2.4,
	/** ...and this far over or under the pilot's feet (m): from the sidewalk, not a roof. */
	sameFloor: 1.6,
	/**
	 * Within this of the Veritech's middle on plan (m), the hold repairs it:
	 * beside its feet, and from every spot the pilot could get back in from
	 * (onfoot/exit BOARD_REACH round its box; checked in depot/run.test, #754).
	 */
	craftReach: 9
} as const;

export type RepairTuning = typeof REPAIR;

/** Where a depot's toolkits wait, and the building it goes with. */
export interface Rack {
	readonly building: number;
	readonly at: Vec3;
}

export interface Repair {
	/** A toolkit in the pilot's hand, in the machine or out of it (#918: no stowing): one at most. */
	readonly toolkit: boolean;
	/** Ms held so far on this toolkit; kept when the hold is let go. */
	readonly heldMs: number;
	/** The depots fallen this run: no rack there now. */
	readonly gone: readonly number[];
}

export function createRepair(): Repair {
	return { toolkit: false, heldMs: 0, gone: [] };
}

/** What the context press does now: take a toolkit, hold to repair, or nothing. */
export type RepairOffer = 'kit' | 'repair' | null;

/**
 * The pilot's feet at `pilot` (null in the machine), the Veritech at `craft`,
 * its hull hits `hits`: what the press, or the hold, does.
 */
export function repairOffer(
	r: Repair | null | undefined,
	racks: readonly Rack[],
	pilot: Vec3 | null,
	craft: Vec3,
	hits: number,
	t: RepairTuning = REPAIR
): RepairOffer {
	if (!r || !pilot) return null;
	if (r.toolkit) {
		if (hits <= 0) return null;
		return Math.hypot(pilot.x - craft.x, pilot.z - craft.z) <= t.craftReach ? 'repair' : null;
	}
	const near = racks.some(
		(k) =>
			!r.gone.includes(k.building) &&
			Math.hypot(pilot.x - k.at.x, pilot.z - k.at.z) <= t.rackReach &&
			Math.abs(pilot.y - k.at.y) <= t.sameFloor
	);
	return near ? 'kit' : null;
}

/** Took a toolkit from the rack. */
export function takeToolkit(r: Repair): Repair {
	return r.toolkit ? r : { ...r, toolkit: true, heldMs: 0 };
}

/**
 * One step of the hold, `dtMs` long: filling while `holding` beside the
 * Veritech with a toolkit (`offer` 'repair'), else where it was. `done` when
 * it fills: the toolkit is spent, and the caller clears the hull's hits.
 */
export function holdRepair(
	r: Repair,
	offer: RepairOffer,
	holding: boolean,
	dtMs: number,
	t: RepairTuning = REPAIR
): { repair: Repair; done: boolean } {
	if (offer !== 'repair' || !holding) return { repair: r, done: false };
	const heldMs = r.heldMs + dtMs;
	if (heldMs >= t.holdMs) return { repair: { ...r, toolkit: false, heldMs: 0 }, done: true };
	return { repair: { ...r, heldMs }, done: false };
}

/** How full the radial is, 0 to 1. */
export function repairFill(r: Repair | null | undefined, t: RepairTuning = REPAIR): number {
	return r ? Math.min(1, r.heldMs / t.holdMs) : 0;
}

/** A depot fell (#454): its rack is gone for the run. */
export function depotFell(r: Repair, racks: readonly Rack[], building: number): Repair {
	if (r.gone.includes(building) || !racks.some((k) => k.building === building)) return r;
	return { ...r, gone: [...r.gone, building] };
}

/**
 * A spare Veritech (#451) comes up nearly empty: no toolkit (David). Only
 * with `?hand=off` now: the kit is the pilot's, and stays in their hand (#918).
 */
export function spareRepair(r: Repair): Repair {
	return r.toolkit || r.heldMs ? { ...r, toolkit: false, heldMs: 0 } : r;
}
