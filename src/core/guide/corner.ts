/**
 * The corner (#1150): a foe fires from a street corner and steps back behind
 * it between bursts. David, 2026-12-12: "I want them to feel less 'dumb'...
 * and other city-biome related things." The evaluation's item 7: "a holding
 * foe near an intersection fires from the corner and steps back behind it
 * between bursts".
 *
 * Before this a foe at its stand-off from a Veritech stood in the open of its
 * street the whole fight, though the city is all corners. Now, with a cross
 * street at hand, a foe whose unit type does it takes the corner: it fires a
 * burst from the mouth of the cross street, steps sideways into it, out of
 * the machine's line behind the corner building, waits a moment, and steps
 * out for the next. Its body stays turned on the machine the whole time.
 *
 * **The kinds stay different** (David: "the different AIs definitely feel
 * different from each other"): a row per unit type, never one number.
 * - The Regult (a grunt) never takes a corner: it stands in the street, and
 *   shuffles (guide/footwork).
 * - The Glaug (the officer) does: it is the one you have to dig out.
 * - The boss never hides (#910: relentless): it glides in the open.
 *
 * Only against the machine: a pilot on foot it does not fear (#411).
 *
 * How it sits in the mind (#813): a `Peek` on the foe's roam state, stepped
 * inside guide/roam stepRoam on the fixed step; guide/roam finds the corner
 * and turns the peek into velocity. It rolls on the foe's own seeded
 * generator, and only when it steps behind a corner. Engine-free, no clock.
 *
 * Standard; `?corners=off` is the kill switch (`sim`: it changes the rules).
 * Every number in CORNERS is a guess (taste:pacing), not yet seen by David.
 */
import type { Role } from '../waves/waves';

/** How one unit type uses a corner. */
export interface Corner {
	/** It takes a corner this near along its street, metres. */
	readonly reach: number;
	/**
	 * ...with the machine no nearer the corner than this share of its
	 * stand-off (nearer, it backs up instead, guide/footwork), and no further
	 * than its stand-off and `slack` metres.
	 */
	readonly near: number;
	readonly slack: number;
	/**
	 * Behind the corner it stands this far into the cross street past its own
	 * street's edge, metres: the least that is out of the machine's line with
	 * `margin` to spare, tried every `CORNER_DEPTH_STEP` up to `deepest` (a
	 * corner building may stand back from the street).
	 */
	readonly depth: number;
	readonly deepest: number;
	readonly margin: number;
	/** Its ground speed to the corner, out and back, m/s. */
	readonly speed: number;
	/** It waits behind the corner this long between bursts, ms, least and most. */
	readonly hideMs: readonly [number, number];
	/** Out in the open with no burst finished, it steps back after this, ms. */
	readonly outMs: number;
	/** Ms after it gives a corner up before it takes another. */
	readonly againMs: number;
}

/** Each unit type's use of a corner, by wave role; null, it never takes one. */
export type Corners = Readonly<Record<Role, Corner | null>>;

export const CORNERS = {
	// The grunt: stands in the street.
	tactical: null,
	// The officer: a burst from the corner, then behind it.
	officer: {
		reach: 55,
		near: 0.68,
		slack: 25,
		depth: 10,
		deepest: 28,
		margin: 5,
		speed: 20,
		hideMs: [1200, 2400],
		outMs: 3500,
		againMs: 4000
	},
	// The green Queadluun-Rau (#1834): a flyer, never hides.
	armour: null,
	// The siege walker (#1836): too broad to hide behind a corner, and never tries.
	siege: null,
	// The boss: never hides.
	boss: null
} as const satisfies Corners;

/** With no corner at hand it looks for one again after this, ms: a sight line is not free. */
export const CORNER_LOOK_MS = 500;

/** The places behind a corner it tries are this far apart, metres. */
export const CORNER_DEPTH_STEP = 6;

/** A step out or back that has not got there in this long is given up, ms: something is in its way. */
export const CORNER_STUCK_MS = 8000;

/** It is at its place inside this, metres. */
export const CORNER_THERE = 1.5;

/** `?corners=off` (#1150): the kill switch; a foe stands in its street to shoot, as before. On otherwise. */
export function cornersEnabled(search: string): boolean {
	const raw = new URLSearchParams(search).get('corners')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/** The corner play a foe of `role` has: with no role (a run without waves), none. */
export function cornerOf(table: Corners, role: Role | undefined): Corner | null {
	return role ? table[role] : null;
}

/**
 * A corner it can take: the intersection, which side of its street it hides
 * on (-1 or +1 across it), and how far into the cross street, metres.
 */
export interface CornerAt {
	readonly i: number;
	readonly j: number;
	readonly side: number;
	readonly depth: number;
}

/** One foe's corner play, kept in its roam state. */
export interface Peek {
	/**
	 * `out`: making for the mouth of the cross street, or there and firing.
	 * `in`: stepping behind the corner, or waiting there. `leave`: giving the
	 * corner up, back into its own street first.
	 */
	readonly phase: 'none' | 'out' | 'in' | 'leave';
	/** The corner it has; null with none. */
	readonly at: CornerAt | null;
	/** Ms at its place in this phase, and ms in this phase at all. */
	readonly ms: number;
	readonly ageMs: number;
	/** How long this wait behind the corner is, ms. */
	readonly hideMs: number;
	/** Its bursts when it last stepped out (`Roam.bursts`): one more, finished, and it steps back. */
	readonly bursts: number;
	/** Ms till it looks for a corner again. */
	readonly waitMs: number;
}

export function createPeek(): Peek {
	return { phase: 'none', at: null, ms: 0, ageMs: 0, hideMs: 0, bursts: 0, waitMs: 0 };
}

/** Whether it has a corner: making for it, at it, behind it, or leaving it. */
export const peeking = (p: Peek | undefined | null): p is Peek => !!p && p.phase !== 'none';

/** What one step of a foe's corner play reads. */
export interface PeekInput {
	readonly corner: Corner;
	/** It holds at its stand-off on a charge at a machine it has spotted, free to take a corner. */
	readonly engaged: boolean;
	/** The corner it has is still one to hold: the machine neither too near it nor too far. */
	readonly held: boolean;
	/** It is at its place for this phase (inside `CORNER_THERE`). */
	readonly there: boolean;
	/** It is back inside its own street. */
	readonly inStreet: boolean;
	/** Its guns: bursts fired since its action began, and rounds left in this one. */
	readonly bursts: number;
	readonly left: number;
	/** A corner at hand, or null; asked only when it looks for one. */
	readonly find: () => CornerAt | null;
	/** Whether its place behind the corner is out of the machine's line; asked once a wait. */
	readonly hidden: () => boolean;
	readonly dtMs: number;
	/** Its own seeded generator. */
	readonly r: () => number;
}

/** One fixed step of a foe's corner play. */
export function stepPeek(was: Peek, i: PeekInput): Peek {
	const c = i.corner;
	if (was.phase === 'none') {
		const waitMs = Math.max(0, was.waitMs - i.dtMs);
		if (!i.engaged || waitMs > 0) return waitMs === was.waitMs ? was : { ...was, waitMs };
		const at = i.find();
		if (!at) return { ...was, waitMs: CORNER_LOOK_MS };
		return { phase: 'out', at, ms: 0, ageMs: 0, hideMs: 0, bursts: i.bursts, waitMs: 0 };
	}
	const ageMs = was.ageMs + i.dtMs;
	if (was.phase === 'leave') {
		// Back in its street, or something will not let it: the corner is done with.
		if (i.inStreet || ageMs >= CORNER_STUCK_MS) return { ...createPeek(), waitMs: c.againMs };
		return { ...was, ageMs };
	}
	if (!i.engaged || !i.held || ageMs >= CORNER_STUCK_MS)
		return { ...was, phase: 'leave', ms: 0, ageMs: 0 };
	const ms = i.there ? was.ms + i.dtMs : was.ms;
	if (was.phase === 'out') {
		// A burst fired from the corner and finished, or too long in the open: behind it.
		const fired = i.bursts !== was.bursts && i.left === 0;
		if (fired || ms >= c.outMs)
			return {
				...was,
				phase: 'in',
				ms: 0,
				ageMs: 0,
				hideMs: c.hideMs[0] + i.r() * (c.hideMs[1] - c.hideMs[0])
			};
		return { ...was, ms, ageMs };
	}
	// Behind the corner: its wait over, out again, unless the machine has come round to see it there.
	if (ms >= was.hideMs) {
		if (!i.hidden()) return { ...was, phase: 'leave', ms: 0, ageMs: 0 };
		return { ...was, phase: 'out', ms: 0, ageMs: 0, bursts: i.bursts };
	}
	return { ...was, ms, ageMs };
}
