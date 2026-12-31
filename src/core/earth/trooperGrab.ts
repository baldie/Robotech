/**
 * A Shock Trooper's grab (#4073): up close it reaches for somebody on foot, lifts
 * them in its left claw, and throws them unless they break free first.
 *
 * By Decision 0021 this is something it can do, and what it knows of when it can:
 * how far its arm reaches, and that a reach takes it a moment. It is told who is
 * there to be taken (`Grasp`), never looks for "the player"; and one who has run
 * out of its reach by the time its claw comes round is missed.
 *
 * The grab is on its own record (`TrooperMind.grab`), the pilot's part of it on
 * theirs (onfoot/tossed). The way out is the Use, pressed again and again: each
 * press is an edge off the input record, whatever device it came from, so one held
 * down is one press. While somebody is held or down no other press does anything,
 * and nothing hurts them but the throw.
 *
 * Taste call (taste:pacing): every number is a guess, not yet seen by David.
 */
import type { PlayerId } from '../players/id';
import type { Vec3 } from '../math';
import type { Run, RunInput, RunRules } from '../run';
import type { Scout } from './scout';

export const GRAB = {
	/** It takes hold of somebody whose middle is this near its own (m), and no more than this above or below its feet. */
	reach: 4.6,
	high: 1.6,
	/** ...no further round from the way it faces than this (radians). */
	arc: 0.6,
	/** Nearer than this (m) it walks in for it, to `stand` from them, for no longer than `closeMs`. */
	lunge: 10,
	stand: 3.4,
	closeMs: 3500,
	/** Its claw comes up this long before it closes (ms): the time there is to run. */
	raiseMs: 550,
	/** Where it holds them, their soles from its feet (m): to its left, ahead, up. */
	hold: { side: 1.1, ahead: 1.75, up: 2.6 },
	/** They have this long to break free (ms): this many presses, and it squeezes back this share of them a second. */
	windowMs: 3000,
	presses: 7,
	drain: 0.18,
	/** The throw: along the ground and up (m/s), and its arm's way through (ms). */
	throw: { along: 11, up: 5, ms: 450 },
	/** Till it tries again (ms): after it had somebody, and after it missed or gave up closing in. */
	restMs: 9000,
	missMs: 3500,
	/** What the throw takes: 1 of the pilot's 3, as a Scout's claw does (./scout `SCOUT.claw.damage`). */
	damage: 1 / 3,
	/** Nothing hurts them, and nothing takes hold of them, for this long after they are free or up (ms). */
	graceMs: 1500
} as const;

export interface Grab {
	/** `close`: walking in. `raise`: its claw coming up. `hold`: it has them. `throw`: its arm going through. */
	readonly phase: 'close' | 'raise' | 'hold' | 'throw';
	readonly ms: number;
	/** Whom it has. Absent: a player alone. */
	readonly who?: PlayerId;
	/** How near they are to breaking free, 0 to 1. */
	readonly fill: number;
}

/** Somebody there to be taken hold of, as it is told. */
export interface Grasp {
	readonly who?: PlayerId;
	/** Their soles. */
	readonly at: Vec3;
	/** On their feet, and nothing keeps it from taking them. */
	readonly free: boolean;
	/** In something's hands. */
	readonly held: boolean;
}

/** Where `s` holds somebody: their soles. */
export function holdAt(s: Pick<Scout, 'position' | 'heading'>): Vec3 {
	const { side, ahead, up } = GRAB.hold;
	const [sin, cos] = [Math.sin(s.heading), Math.cos(s.heading)];
	const { x, y, z } = s.position;
	return { x: x + sin * ahead + cos * side, y: y + up, z: z + cos * ahead - sin * side };
}

/** The one that has hold of `run`'s pilot, or is throwing them; undefined: none. */
export const holderOf = (_run: Pick<Run, 'scouts' | 'you'>): Scout | undefined => undefined;

/** How near `run`'s pilot is to breaking free, 0 to 1; null: nothing has them. */
export const struggleOf = (_run: Pick<Run, 'scouts' | 'you' | 'foot'>): number | null => null;

/** `run`'s pilot as an Invid finds them to take hold of; null: not out on their feet at all. */
export const graspOf = (_run: Run): Grasp | null => null;

/** The pilot's part of the grab this step, before they move; null: nobody has them, nor had. */
export const gripped = (
	_run: Run,
	_input: RunInput,
	_rules: RunRules
): { readonly run: Run; readonly input: RunInput } | null => null;

/** `run` with a throw's harm done, if its pilot came down from one this step. */
export const landedHarm = (run: Run, _rules: RunRules): Run => run;
