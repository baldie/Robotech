import { seeded } from '../breach/random';
import type { Vec3 } from '../math';

/**
 * The boost wake (#2403): a low full-boost pass down a Macross City street
 * blows the windows out behind the fighter, a beat after it passes, in a
 * line that chases it down the block. Invented, not canon: the pressure wake
 * of a supersonic VF-1 in the SDF-1's hold.
 *
 * Core decides where and when, on the fixed tick: while the fighter is on the
 * afterburner under the roofline, each step lays wake points along the path
 * it just flew, each due a seeded 0.25 to 0.4 s later on the run's clock. A
 * point whose time has come is said in the step (`RunStep.boostWake`), and
 * the city's glass breaks there at the `wake` cause (city/glass), the panes
 * either side and below the height it was laid at. Render and sound only
 * read it: the glass's own break, shards and tinkle.
 *
 * Ships standard since #2476 (David: "keep boost wake"); `?boostwake=off` is
 * the kill switch.
 */

/** The tuning, one place (pacing): played and kept by David on 2026-12-21, #2476. */
export const BOOST_WAKE = {
	/** Highest (m) over the street under it a pass still leaves a wake: under the roofline. */
	ceiling: 30,
	/** Lowest (m) over the street: a fighter rolling on its wheels leaves none. */
	floor: 1.5,
	/** A point breaks this long (ms) after the fighter passed it, seeded between the two. */
	delayMs: [250, 400] as const,
	/** Metres of flown path between two wake points. */
	spacing: 6,
	/** Points laid in one step, at most: a jump in position never floods the glass. */
	perStep: 2,
	/** Points waiting, at most: the oldest are dropped past it. */
	queued: 48
} as const;

export type BoostWakeTuning = typeof BOOST_WAKE;

/** A wake point laid: where, and when (run clock, ms) the glass there breaks. */
export interface WakePoint {
	readonly at: Vec3;
	readonly due: number;
}

/** The run's wake (`Run.boostWake`): plain data, on the run's record. */
export interface BoostWakeState {
	/** Points laid and not yet due, oldest first. */
	readonly pending: readonly WakePoint[];
	/** Metres flown in the wake since the last point laid. */
	readonly carry: number;
	/** Points laid this run: each one's seed. */
	readonly laid: number;
}

/** The rules: the tuning, and the street's height under a point (city/ground `groundTop`). */
export interface BoostWakeRules {
	readonly tuning: BoostWakeTuning;
	readonly street: (x: number, z: number) => number;
}

export const NO_WAKE: BoostWakeState = { pending: [], carry: 0, laid: 0 };

/**
 * `?boostwake=off` (#2403, #2476) the kill switch: the wake is on unless it
 * says off. A `sim` switch: it changes the rules.
 */
export function pickBoostWake(search: string): boolean {
	const raw = new URLSearchParams(search).get('boostwake')?.trim().toLowerCase();
	return raw !== 'off' && raw !== '0' && raw !== 'false';
}

/** Whether `at` is low enough over its street, and not on it, to leave a wake. */
export function underRoofs(at: Vec3, rules: BoostWakeRules): boolean {
	const over = at.y - rules.street(at.x, at.z);
	return over >= rules.tuning.floor && over <= rules.tuning.ceiling;
}

/**
 * One tick of the wake. `live` is whether the fighter is on the afterburner
 * in Fighter this step; `from` and `to` its position before and after it.
 * Returns the new state and the points due by `clock` (run clock, ms), in
 * the order they were laid.
 */
export function stepBoostWake(
	state: BoostWakeState,
	from: Vec3,
	to: Vec3,
	live: boolean,
	clock: number,
	rules: BoostWakeRules
): { readonly state: BoostWakeState; readonly due: readonly Vec3[] } {
	const t = rules.tuning;
	let pending = state.pending;
	let carry = live ? state.carry : 0;
	let laid = state.laid;
	if (live) {
		const dx = to.x - from.x,
			dy = to.y - from.y,
			dz = to.z - from.z;
		const length = Math.hypot(dx, dy, dz);
		const added: WakePoint[] = [];
		// Each point `spacing` on from the last, along this step's segment.
		let s = t.spacing - carry;
		while (length > 0 && s <= length && added.length < t.perStep) {
			const k = s / length;
			const at = { x: from.x + dx * k, y: from.y + dy * k, z: from.z + dz * k };
			if (underRoofs(at, rules)) {
				const [lo, hi] = t.delayMs;
				const due = clock + lo + (hi - lo) * seeded(laid * 0x9e3779b1)();
				added.push({ at, due });
				laid++;
			}
			s += t.spacing;
		}
		carry = length > 0 ? Math.min(t.spacing, length - (s - t.spacing)) : carry;
		if (added.length) {
			pending = [...pending, ...added].sort((a, b) => a.due - b.due);
			if (pending.length > t.queued) pending = pending.slice(pending.length - t.queued);
		}
	}
	let i = 0;
	while (i < pending.length && pending[i]!.due <= clock) i++;
	const due = i ? pending.slice(0, i).map((p) => p.at) : NONE;
	if (i) pending = pending.slice(i);
	if (pending === state.pending && carry === state.carry && laid === state.laid)
		return { state, due };
	return { state: { pending, carry, laid }, due };
}

const NONE: readonly Vec3[] = [];
