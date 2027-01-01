/**
 * An Invid's body hitting the ground (#4333), told once a fall for the crash and the dust
 * together: a Scout, a Soldier, a Shock Trooper and a Royal Command Battloid. An Enforcer's
 * is its own (#4167, ./enforcerStep), with the shake only it makes.
 *
 * Killed on its feet, it goes over for as long as it is drawn doing so, and hits as it lies
 * down. Shot out of the air it goes over as it drops, and hits once it is both down and over.
 * So there is one impact, not a landing and then another.
 *
 * Engine-free, on the fixed tick. Taste call (taste:pacing): a guess, not yet seen by David.
 */
import type { Vec3 } from '../math';
import type { Run } from '../run';
import type { Scout, ScoutStep } from './scout';
import type { InvidKind } from './tremors';

/** Killed: ms it has been going over, and whether its body has hit the ground. */
export interface Fall {
	readonly ms: number;
	readonly hit: boolean;
}

/** Whose body it was, and where its middle hit the ground. */
export interface InvidCrash {
	readonly who: Exclude<InvidKind, 'enforcer'>;
	readonly at: Vec3;
}

/**
 * How each goes over, as render/city draws it: this long on its feet (ms), this many times as
 * fast while it drops out of the air, its middle then this far ahead of where its feet are (m).
 */
export const BODY_FALL = {
	scout: { hitMs: 650, air: 1, ahead: 0 },
	// Onto its back.
	soldier: { hitMs: 1200, air: 1, ahead: -1.1 },
	// Onto its belly, its legs gone from under it.
	shockTrooper: { hitMs: 1700, air: 2.5, ahead: 0 },
	// Onto its face.
	royalCommand: { hitMs: 1848, air: 2.5, ahead: 4 }
} as const;

/**
 * How far over `s` is drawn (ms), `ms` after it was `was`: as far as core has it, so it is down
 * as its crash is heard; while it drops (`up`) it goes over sooner, and no further than that.
 */
export function overBy(
	was: number,
	s: Scout,
	who: InvidCrash['who'],
	up: boolean,
	ms: number
): number {
	void [s, who, up, ms];
	return was;
}

/** `run` with each of `went` that was killed a step further over, and whose bodies hit the ground. */
export function bodiesFall(
	run: Run,
	went: readonly ScoutStep[]
): { readonly run: Run; readonly crashes: readonly InvidCrash[] } {
	void went;
	return { run, crashes: [] };
}
