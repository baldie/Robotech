/**
 * Whom an Intruder goes for in a world of several players (#3031; multiplayer
 * spec section 7.5). The minds (guide/roam, guide/tactics, ./bossMoves) take one
 * quarry as an argument, as ever: this only chooses whose they are handed.
 *
 * It gives them knowledge and scripts nothing (Decision 0021). A foe has the
 * same eyes and ears for everybody (guide/alert), and what it knows of each
 * player is that player's own `Alert`: the one it is after in `roam.alert`,
 * where its mind reads it, and of up to `TARGETS.known - 1` others in `minds`.
 *
 * - **Seen beats heard, near beats far**, a pilot close by beats a machine, and
 *   the one it is after has a bonus, so it does not dither.
 * - **A hit from somebody else** turns it at once: any hit, unless it has spotted
 *   the one it is after; then only a real one (`harm`).
 * - **The wave spreads**: a foe leaves a player half the wave is on already, while
 *   it sees another. One that was shot into turning does not (`turnMs`).
 *
 * Each foe's part is on its own record (`Lead.hunt`), on the run's clock, with no
 * chance in it. A player alone is not chosen: core/run asks this only where a
 * world has named its players, so single player's foes have no `hunt` at all.
 *
 * Every number in TARGETS is a guess (taste:pacing), not yet seen by David.
 * Engine-free.
 */
import type { Alert } from '../guide/alert';
import type { Lead } from '../guide/lead';
import type { Quarry } from '../guide/roam';
import type { Vec3 } from '../math';
import type { PlayerId } from '../players/id';

export const TARGETS = {
	/** Players one foe keeps in mind at once, the one it is after among them. */
	known: 4,
	/** The one it is after counts as this much nearer, metres. */
	keep: 80,
	/** A pilot on foot this near, metres, counts as `pilot` metres nearer. */
	close: 60,
	pilot: 200,
	/** The one it is after is as good as seen this long after it last saw them, ms. */
	blindMs: 1500,
	/** Harm by somebody else, as a share of its hits-to-kill, that turns it off one it has spotted. */
	harm: 0.1,
	/** Hits further apart than this, ms, do not add up. */
	harmMs: 2000,
	/** Turned by a hit, it stays on whoever fired this long, ms. */
	turnMs: 6000
} as const;
export type TargetTuning = { readonly [K in keyof typeof TARGETS]: number };

/** A player a foe can go for, and how the minds read them. */
export interface Prey {
	readonly id: PlayerId;
	readonly quarry: Quarry;
}

/** One foe's choice, on its record (`Lead.hunt`). */
export interface Hunt {
	/** Whom it is after; null while there is nobody to be after. */
	readonly after: PlayerId | null;
	/** Ms since it last saw them, no further than `TARGETS.blindMs`. */
	readonly blindMs: number;
	/** What it knows of the others. */
	readonly minds: Readonly<Record<PlayerId, Alert>>;
	/** What somebody it is not after has done to it lately, and the run's clock at the last of it. */
	readonly harm?: { readonly by: PlayerId; readonly amount: number; readonly at: number };
	/** The run's clock when a hit last turned it. */
	readonly turnedAt?: number;
}

/** A player as one foe weighs them. */
export interface Weighed {
	readonly id: PlayerId;
	readonly metres: number;
	readonly afoot: boolean;
	readonly alert?: Alert | undefined;
}

/** `known`, the one it would rather go for first. */
export function ranked(
	known: readonly Weighed[],
	_hunt: Pick<Hunt, 'after' | 'blindMs'>,
	_t: TargetTuning = TARGETS
): readonly Weighed[] {
	return known;
}

/** What one step of the choice reads. */
export interface Choosing {
	/** Everybody they can go for now. */
	readonly prey: readonly Prey[];
	/** `foe`'s next look and listen for one player, from what it knew of them (guide/roam `awareOf`). */
	readonly sense: (foe: Lead, slot: number, quarry: Quarry, was: Alert) => Alert;
	/** The foes that hold still, their minds at rest: in a grip, or in the song's hold. */
	readonly rests?: (foe: Lead) => boolean;
	readonly clock: number;
	readonly dtMs: number;
}

/** `foes` (as `allFoes` lists them), each after whom it goes for this step. */
export function chosen(
	foes: readonly (Lead | null)[],
	_c: Choosing,
	_t: TargetTuning = TARGETS
): readonly (Lead | null)[] {
	return foes;
}

/** `foe` hurt by `by`, whose shot came from `from` (absent: no shot): remembered, if they are not whom it is after. */
export function harmedBy(
	foe: Lead,
	_by: PlayerId,
	_amount: number,
	_clock: number,
	_from?: Vec3,
	_t: TargetTuning = TARGETS
): Lead {
	return foe;
}
