/**
 * The mid-street turn (#1150): a foe that decides to turn round mid-street
 * counts how far along the street it already is. David, 2026-12-12: "I want
 * them to feel less 'dumb'".
 *
 * Before this, a decision to hunt, back off or look into a sound turned a foe
 * round whenever the intersection behind it ranked better than the one ahead,
 * however far it had come. Ten metres short of the next corner it turned and
 * walked the whole street back, because the far end was a little nearer its
 * goal than the near end. Round a run of street built over (#664), or with
 * street routes off, that happens; from the street it reads as a foe that
 * changed its mind for no reason. Now each end is counted with the street
 * left to walk to it: it turns only if the way back, counted from where it
 * stands, is the shorter.
 *
 * **The kinds stay different** (David: "the different AIs definitely feel
 * different from each other"): a row per unit type, never one number. Each
 * row is how much shorter the way back must be before the foe turns, metres.
 * - The Regult (a grunt) would rather plod on: the way back must save a lot.
 *   Its 35 % chance to turn at all (guide/skill `tactics`) stands as well.
 * - The Glaug (the officer) reads the street exactly: the shorter way wins.
 * - The boss, a flyer, takes the shorter way too: going on past a corner
 *   it should have turned at costs it a block round, and it is relentless
 *   (#910), not careless.
 *
 * How it sits in the mind (#813): a pure check inside guide/roam stepRoam on
 * the fixed step, from the two ends' ranks and where the foe stands. No new
 * state on the foe's record. Nothing rolls. No clock.
 *
 * Standard (David kept "Counted", 2026-12-16, #1674). Every number in
 * MIDTURN is a guess (taste:pacing).
 */
import type { Role } from '../waves/waves';

/** How one unit type turns round mid-street. */
export interface MidTurn {
	/** The way back must be this much shorter than on, metres, before it turns. */
	readonly slack: number;
}

/** Each unit type's mid-street turn, by wave role. */
export type MidTurns = Readonly<Record<Role, MidTurn>>;

export const MIDTURN = {
	// The grunt: plods on unless the way back is far shorter.
	tactical: { slack: 50 },
	// The officer: the shorter way.
	officer: { slack: 0 },
	// The green Queadluun-Rau (#1834): it flies too, the shorter way.
	armour: { slack: 0 },
	// The siege walker (#1836): turning is slow for it, so it plods on further than a grunt.
	siege: { slack: 80 },
	// The boss: the shorter way; it flies, and turning costs it nothing.
	boss: { slack: 0 }
} as const satisfies MidTurns;

/** The mid-street turn a foe of `role` has: with no role (a run without waves), the boss's. */
export function turnerOf(table: MidTurns, role: Role | undefined): MidTurn {
	return table[role ?? 'boss'];
}

/**
 * Whether a foe mid-street turns back. `back` and `on` are the two ends'
 * ranks (higher is better, in metres: guide/roam `ranker`); `backLeft` and
 * `onLeft` the street it has to walk to each. With no turner it goes by the
 * ranks alone, as before.
 */
export function turnsBack(
	back: number,
	on: number,
	backLeft: number,
	onLeft: number,
	turner: MidTurn | null
): boolean {
	if (!turner) return back > on;
	return back - backLeft > on - onLeft + turner.slack;
}
