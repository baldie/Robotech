/**
 * High ground (#1150). David, 2026-12-12: the foes should "take the high
 * ground".
 *
 * Till now no foe used height for a shot. A foe hunting with something its
 * rounds stop on between its guns and its quarry (a building's corner, a
 * highway deck, the wall a Battloid kneels behind, #689) stood there with
 * its guns quiet, or walked round. Now, by its body:
 *
 * - **The boss climbs.** Its line blocked for `afterMs`, it rises to the
 *   lowest height that gives it one, up to `max` metres over where it flies,
 *   and fires down over the roof. It settles a rung at a time as lower lines
 *   open, and comes back down when the hunt is over. If no height it can
 *   reach gives a line, it does not climb: it comes round, as before.
 * - **The Glaug pops up.** On its boosters (#770, core/mind/boosters) it
 *   lifts its soles to the lowest height that clears the line, up to `max`,
 *   fires from the top of the rise while its hover time lasts, and drops back
 *   to its feet to fill it again. A wall is no shelter from it for long;
 *   a tower still is.
 * - **The Regult cannot.** It has no boost-hover: what is cover from a grunt
 *   stays cover, which is part of why it is the grunt.
 *
 * Not built: a Glaug landing on a roof or a deck and walking there. A walker's
 * ground is the street (its `ground`), and standing it on a roof is the
 * contact step's business, wider than this card. The pop-up gives the same
 * line with the body it has.
 *
 * How it sits in the mind (#813): a `Perch` on the foe's roam state, stepped
 * inside guide/roam stepRoam on the fixed step. It looks every `lookMs` (a
 * line through the city is not free), counts its own ms, and has no chance in
 * it. The quarry is an argument.
 *
 * Standard; `?highground=off` is the kill switch (`sim`: it changes the rules).
 * Every number in HIGHGROUND is a guess (taste:pacing), not yet seen by David.
 */
import type { Role } from '../waves/waves';

/** How one unit type takes height; null, it never does. */
export interface High {
	/**
	 * `climb`: a flyer rises over where it flies. `pop`: a walker with a
	 * boost-hover lifts its soles off the street while its hover time lasts.
	 */
	readonly style: 'climb' | 'pop';
	/** Its line blocked this long, ms, it goes up: cover buys the player this much. */
	readonly afterMs: number;
	/** The rungs it tries, metres apart, and the most it rises, metres. */
	readonly step: number;
	readonly max: number;
	/** It looks for a line this often, ms. */
	readonly lookMs: number;
}

export type Highs = Readonly<Record<Role, High | null>>;

export const HIGHGROUND: Highs = {
	// The grunt keeps the street.
	tactical: null,
	// The officer: two seconds behind a wall, then up on its boosters, soles to 24 m at most.
	officer: { style: 'pop', afterMs: 2000, step: 6, max: 24, lookMs: 250 },
	// The green Queadluun-Rau (#1834): it flies, so climbs as the boss does, slower and lower.
	armour: { style: 'climb', afterMs: 2000, step: 10, max: 80, lookMs: 250 },
	// The siege walker (#1836): it walks, never flies, so it keeps the street.
	siege: null,
	// The boss: a second and a half, then up to 112 m over where it flies.
	boss: { style: 'climb', afterMs: 1500, step: 14, max: 112, lookMs: 250 }
};

/** `?highground=off` (#1150): the kill switch; no foe takes height for a shot. On otherwise. */
export function highGroundEnabled(search: string): boolean {
	const raw = new URLSearchParams(search).get('highground')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/** How a foe of `role` takes height: with no role (a run without waves), the flyer's, the boss's. */
export function highOf(table: Highs, role: Role | undefined): High | null {
	return table[role ?? 'boss'];
}

/** One foe's perch, kept in its roam state. */
export interface Perch {
	/** Metres it is risen, or rising, for a line: 0, none. */
	readonly lift: number;
	/** Ms its line has been blocked without a break. */
	readonly blockedMs: number;
	/** Ms to its next look. */
	readonly lookMs: number;
}

export function createPerch(): Perch {
	return { lift: 0, blockedMs: 0, lookMs: 0 };
}

/** What one step of a foe's perch reads. */
export interface PerchInput {
	readonly high: High;
	/** It is hunting a quarry it knows, and neither falling back nor on a plan. */
	readonly active: boolean;
	/** Whether, risen `lift` metres, its guns have a line to its quarry. */
	readonly clear: (lift: number) => boolean;
	readonly dtMs: number;
}

/** One fixed step of a foe's perch. Off the hunt, it is down: nothing held. */
export function stepPerch(was: Perch, i: PerchInput): Perch {
	const h = i.high;
	if (!i.active) return was.lift || was.blockedMs ? { ...createPerch(), lookMs: was.lookMs } : was;
	const lookMs = was.lookMs - i.dtMs;
	// Between looks, a blocked line stays blocked: its wait runs on.
	if (lookMs > 0)
		return { ...was, blockedMs: was.blockedMs > 0 ? was.blockedMs + i.dtMs : 0, lookMs };
	const next = lookMs + h.lookMs > 0 ? lookMs + h.lookMs : h.lookMs;
	if (i.clear(was.lift)) {
		// A line from here. Lower, if a rung down has one too.
		const down = Math.max(0, was.lift - h.step);
		const lift = was.lift > 0 && i.clear(down) ? down : was.lift;
		return { lift, blockedMs: 0, lookMs: next };
	}
	const blockedMs = was.blockedMs + i.dtMs;
	// Cover holds a while before it goes up; already up, it looks higher at once.
	if (was.lift === 0 && blockedMs < h.afterMs) return { lift: 0, blockedMs, lookMs: next };
	// The lowest other rung that gives a line; none, and it comes down and goes round.
	for (let lift = h.step; lift <= h.max + 1e-6; lift += h.step)
		if (Math.abs(lift - was.lift) > 1e-6 && i.clear(lift)) return { lift, blockedMs, lookMs: next };
	return { lift: 0, blockedMs: 0, lookMs: next };
}
