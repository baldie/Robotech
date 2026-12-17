/**
 * The search (#1150): a foe that has lost you looks round the next corners,
 * not at one spot. David, 2026-12-12: "I want them to feel less 'dumb'". The
 * evaluation's item 8: "Search is one point. Lost you, it walks to where it
 * had you and stands. It could check ... the next corner."
 *
 * Before this, a foe that lost sight of you (guide/alert, `lostMs`) walked to
 * the intersection nearest where it last had you and milled there till it
 * forgot you. Breaking line of sight round one corner was enough. Now, once
 * it reaches that place, it walks on to a neighbouring intersection it has
 * not come from (straight on, more often than not), looks, and on to the next,
 * so a player who ducked round the corner may find it coming round after them.
 *
 * **The kinds stay different** (David: "the different AIs definitely feel
 * different from each other"): a row per unit type, never one number.
 * - The Regult (a grunt) checks one corner, half the time; else it stands
 *   where it had you, as before.
 * - The Glaug (the officer) works through three, and keeps at it longest.
 * - The boss checks two, then goes back to hunting as it does.
 *
 * How it sits in the mind (#813): a `Search` on the foe's roam state, begun
 * the step its alert drops from spotted to heard, stepped inside guide/roam
 * stepRoam on the fixed step; its rolls are on the foe's own seeded
 * generator. The next corner is found by the caller (guide/roam), from the
 * street grid. Engine-free, no clock.
 *
 * Standard (decided, #1150); `?search=off` is the kill switch (`sim`: it changes the rules). Every number in SEARCH is
 * a guess (taste:pacing), not yet seen by David.
 */
import type { Vec3 } from '../math';
import type { Role } from '../waves/waves';

/** How one unit type searches once it has lost you. */
export interface Searcher {
	/** The corners it checks past where it had you. */
	readonly corners: number;
	/** The chance it searches at all, 0-1; else it stands where it had you. */
	readonly chance: number;
	/** It gives the search up after this long, ms. */
	readonly maxMs: number;
	/** Of the ways on from a corner, the chance it goes straight on when it can, 0-1. */
	readonly straight: number;
}

/** Each unit type's search, by wave role. */
export type Searches = Readonly<Record<Role, Searcher>>;

export const SEARCH = {
	// The grunt: one corner, half the time.
	tactical: { corners: 1, chance: 0.5, maxMs: 15000, straight: 0.5 },
	// The officer: three, and keeps at it.
	officer: { corners: 3, chance: 1, maxMs: 40000, straight: 0.6 },
	// The green Queadluun-Rau (#1834): two, as the boss.
	armour: { corners: 2, chance: 1, maxMs: 25000, straight: 0.7 },
	// The siege walker (#1836): one corner, then it stands its ground.
	siege: { corners: 1, chance: 0.6, maxMs: 20000, straight: 0.7 },
	// The boss: two, then back to its hunt.
	boss: { corners: 2, chance: 1, maxMs: 25000, straight: 0.7 }
} as const satisfies Searches;

/** `?search=off` (#1150): the kill switch; a foe that lost you stands where it had you, as before. On otherwise. A `sim` switch: it changes what foes do. */
export function searchEnabled(search: string): boolean {
	const raw = new URLSearchParams(search).get('search')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/** The search a foe of `role` has: with no role (a run without waves), the power armour's, the boss's. */
export function searcherOf(table: Searches, role: Role | undefined): Searcher {
	return table[role ?? 'boss'];
}

/** One foe's search, kept in its roam state. */
export interface Search {
	/** Where it lost you: its first place to look. */
	readonly from: Vec3;
	/** The corner it walks to now; null while it still makes for `from`. */
	readonly goal: Vec3 | null;
	/** Corners still to check after `goal`. */
	readonly left: number;
	/** Ms on this search. */
	readonly ms: number;
}

/** What one step of a foe's search reads. */
export interface SearchInput {
	readonly searcher: Searcher;
	/** Its alert now and the step before: a drop from spotted to heard begins a search. */
	readonly was: 'unaware' | 'heard' | 'spotted' | undefined;
	readonly now: 'unaware' | 'heard' | 'spotted' | undefined;
	/** Where its alert has the lead now (absent: none). */
	readonly at: Vec3 | null;
	/** It heard a sound of the world, not you (#1150, guide/worldNoise). */
	readonly world: boolean;
	/** It has reached the place it walks to (`goal`, else `from`). */
	readonly there: boolean;
	/** The next corner from where it stands, the way on it rolls; null, none. */
	readonly next: (straight: boolean) => Vec3 | null;
	readonly dtMs: number;
	readonly r: () => number;
}

/** A new lead this far, metres, from where it lost you is a new sound: the search gives way to it. */
export const SEARCH_MOVED = 40;

const flat = (a: { x: number; z: number }, b: { x: number; z: number }) =>
	Math.hypot(a.x - b.x, a.z - b.z);

/** Where a search walks now: its corner, else where it lost you. */
export const searchGoal = (s: Search | undefined): Vec3 | null => (s ? (s.goal ?? s.from) : null);

/** One fixed step of a foe's search: begun, a corner reached and the next one picked, or over. */
export function stepSearch(was: Search | undefined, i: SearchInput): Search | undefined {
	const f = i.searcher;
	// It has you again, or a new sound takes it elsewhere: the search is over.
	if (i.now === 'spotted') return undefined;
	if (was && i.now === 'heard' && i.at && (i.world || flat(i.at, was.from) > SEARCH_MOVED))
		return undefined;
	if (!was) {
		const lost = i.was === 'spotted' && i.now === 'heard' && !i.world && !!i.at;
		if (!lost || f.corners <= 0 || (f.chance < 1 && i.r() >= f.chance)) return undefined;
		return { from: i.at!, goal: null, left: f.corners, ms: 0 };
	}
	const ms = was.ms + i.dtMs;
	if (ms >= f.maxMs) return undefined;
	if (!i.there) return { ...was, ms };
	if (was.left <= 0) return undefined;
	const goal = i.next(i.r() < f.straight);
	return goal ? { from: was.from, goal, left: was.left - 1, ms } : undefined;
}
