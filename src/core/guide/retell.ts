/**
 * The second look (#1150): a foe that has just had you in its sights does not
 * stare all over again. David, 2026-12-12: "I want them to feel less 'dumb'".
 * The evaluation's item 8: "A pilot hunt restarts its 1.6 s (grunt 2.4 s)
 * stand-and-stare whenever the action changes back to hunt. After the first,
 * a foe that has just had you should fire sooner."
 *
 * Before this, every time a foe's hunt began it stood square on for its whole
 * telegraph (guide/skill `telegraphMs`) before its first burst: also when it
 * had been shooting at you seconds before, and you had only ducked behind a
 * wall or it had only stepped off to cool its guns. Now a foe that fired on a
 * hunt not long ago stands a share of its telegraph, and no more.
 *
 * The first time it has you is unchanged: the full telegraph, the room to run
 * for a door. And every hunt still walks its fire in from wide, burst by
 * burst (guide/roam): the second look is quicker, not deadlier.
 *
 * **The kinds stay different** (David: "the different AIs definitely feel
 * different from each other"): a row per unit type, never one number.
 * - The Regult (a grunt) still dithers: three quarters of its long telegraph,
 *   and it forgets it ever had you in a few seconds.
 * - The Glaug (the officer) snaps back onto you, and remembers for a while.
 * - The boss hardly pauses, and does not forget (#910: relentless).
 *
 * How it sits in the mind (#813): two numbers on the foe's roam state, the
 * sim ms since it last fired on a hunt and the telegraph this hunt stands,
 * set inside guide/roam stepRoam on the fixed step. Nothing rolls. No clock.
 *
 * Standard; `?retell=off` is the kill switch (`sim`: it changes the rules).
 * Every number in RETELL is a guess (taste:pacing), not yet seen by David.
 */
import type { Role } from '../waves/waves';

/** How one unit type takes a second look. */
export interface Retell {
	/** A hunt begun this soon after it last fired on one, ms, is a second look. */
	readonly memoryMs: number;
	/** ...and it stands this share of its telegraph before its first burst, 0-1. */
	readonly share: number;
}

/** Each unit type's second look, by wave role. */
export type Retells = Readonly<Record<Role, Retell>>;

export const RETELL = {
	// The grunt: still dithers, and soon forgets.
	tactical: { memoryMs: 8000, share: 0.75 },
	// The officer: back onto you.
	officer: { memoryMs: 20000, share: 0.4 },
	// The green Queadluun-Rau (#1834): between the officer and the boss.
	armour: { memoryMs: 20000, share: 0.35 },
	// The siege walker (#1836): slow to forget, slow to look again.
	siege: { memoryMs: 20000, share: 0.6 },
	// The boss: hardly a pause.
	boss: { memoryMs: 30000, share: 0.25 }
} as const satisfies Retells;

/** `?retell=off` (#1150): the kill switch; every hunt stands its whole telegraph, as before. On otherwise. */
export function retellEnabled(search: string): boolean {
	const raw = new URLSearchParams(search).get('retell')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/** The second look a foe of `role` has: with no role (a run without waves), the power armour's, the boss's. */
export function retellOf(table: Retells, role: Role | undefined): Retell {
	return table[role ?? 'boss'];
}

/**
 * How long a hunt that begins now stands before its first burst, ms: `full`
 * (its telegraph) the first time, or long after; its share of that if it
 * fired on a hunt `firedMs` ago, inside its memory. `firedMs` absent: never.
 */
export function tellOf(full: number, retell: Retell, firedMs: number | undefined): number {
	return firedMs !== undefined && firedMs <= retell.memoryMs ? full * retell.share : full;
}
