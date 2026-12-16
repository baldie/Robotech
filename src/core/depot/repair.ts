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
 * A pilot carries one toolkit at most. A rack holds one kit at a time (#925):
 * while its kit is in a hand or lying where it was dropped (core/hand) the
 * rack is empty, and it is stocked again when that kit is spent on a repair
 * or a dropped one goes home. A depot that has fallen (#454) has no
 * rack: it is gone for the run. A spare Veritech (#451) comes up without one.
 *
 * Standard since #605 A; `?repair=off` is the kill switch. Engine-free: the
 * run (core/run) keeps a `Repair` and asks `repairOffer` what a press does.
 * `holdMs` is a pacing guess, not yet seen by David (Taste.md).
 */
import { USE_HOLD_MS } from '../input/useHold';
import type { Vec3 } from '../math';
import { holdProgress, stepHold, type Hold } from '../hold/hold';

export const REPAIR = {
	/** How long the hold takes, ms: long enough to be tense, never a wait. The Use's hold (#1730). */
	holdMs: USE_HOLD_MS,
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
	/**
	 * The building of the rack the toolkit in hand came from (#925): that rack
	 * stands empty until the kit is spent. Null or absent: from no rack (a
	 * capture pose) or none in hand.
	 */
	readonly rack?: number | null;
	/** The depots fallen this run: no rack there now. */
	readonly gone: readonly number[];
}

export function createRepair(): Repair {
	return { toolkit: false, heldMs: 0, rack: null, gone: [] };
}

/** What the context press does now: take a toolkit, hold to repair, or nothing. */
export type RepairOffer = 'kit' | 'repair' | null;

/**
 * The standing rack within reach of the pilot's feet that still holds its
 * kit, or null. `empty`: the racks (by building) whose kit is out, in a hand
 * or lying in the street (#925). `usable`: also faced (#1175, onfoot/facing).
 */
export function rackAt(
	r: Repair,
	racks: readonly Rack[],
	pilot: Vec3,
	empty: readonly number[] = [],
	t: RepairTuning = REPAIR,
	usable: (at: Vec3) => boolean = () => true
): Rack | null {
	return (
		racks.find(
			(k) =>
				!r.gone.includes(k.building) &&
				!empty.includes(k.building) &&
				Math.hypot(pilot.x - k.at.x, pilot.z - k.at.z) <= t.rackReach &&
				Math.abs(pilot.y - k.at.y) <= t.sameFloor &&
				usable(k.at)
		) ?? null
	);
}

/**
 * The pilot's feet at `pilot` (null in the machine), the Veritech at `craft`,
 * its hull hits `hits`: what the press, or the hold, does. A rack whose kit
 * is out (`empty`, #925) offers nothing; nor does one not `usable` (#1175:
 * not faced). The Veritech's facing is the caller's (core/run repairNow).
 */
export function repairOffer(
	r: Repair | null | undefined,
	racks: readonly Rack[],
	pilot: Vec3 | null,
	craft: Vec3,
	hits: number,
	t: RepairTuning = REPAIR,
	empty: readonly number[] = [],
	usable: (at: Vec3) => boolean = () => true
): RepairOffer {
	if (!r || !pilot) return null;
	if (r.toolkit) {
		if (hits <= 0) return null;
		return Math.hypot(pilot.x - craft.x, pilot.z - craft.z) <= t.craftReach ? 'repair' : null;
	}
	return rackAt(r, racks, pilot, empty, t, usable) ? 'kit' : null;
}

/** Took a toolkit from the rack at `rack` (its building; #925: that rack is now empty). */
export function takeToolkit(r: Repair, rack: number | null = null): Repair {
	return r.toolkit ? r : { ...r, toolkit: true, heldMs: 0, rack };
}

/**
 * The racks (by building) whose kit is out (#925): the one in hand, and each
 * one lying dropped (`down`, the dropped kits' racks).
 */
export function emptyRacks(
	r: Repair | null | undefined,
	down: readonly (number | null | undefined)[] = []
): number[] {
	const out: number[] = [];
	if (r?.toolkit && r.rack != null) out.push(r.rack);
	for (const k of down) if (k != null && !out.includes(k)) out.push(k);
	return out;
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
	dtMs: number
): { repair: Repair; done: boolean } {
	if (offer !== 'repair' || !holding) return { repair: r, done: false };
	// The shared hold (#1764): its time is `HOLDS.repair`.
	const step = stepHold(repairHold(r), true, dtMs);
	// Spent: it goes back to its rack (#925), which offers one again.
	if (step.done) return { repair: { ...r, toolkit: false, heldMs: 0, rack: null }, done: true };
	return { repair: { ...r, heldMs: step.hold.heldMs }, done: false };
}

/** The repair's hold record (#1764): the shared hold, its time kept on the toolkit. */
export function repairHold(r: Repair): Hold {
	return { action: 'repair', heldMs: r.heldMs };
}

/**
 * How full the radial is, 0 to 1: the shared hold's progress (#1764). The
 * tuning is no longer read (the time is `HOLDS.repair`); callers still pass
 * it until the lift's follow-up to #1764 removes `REPAIR.holdMs` with it.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- see above: goes in #1764's lift follow-up
export function repairFill(r: Repair | null | undefined, _t?: RepairTuning): number {
	return r ? holdProgress(repairHold(r)) : 0;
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
	return r.toolkit || r.heldMs ? { ...r, toolkit: false, heldMs: 0, rack: null } : r;
}
