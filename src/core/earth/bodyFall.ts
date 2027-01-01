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
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import type { Run } from '../run';
import { outOf } from './enforcerBody';
import { scoutUp, type Scout, type ScoutStep } from './scout';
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
	const { hitMs, air } = BODY_FALL[who];
	const by = Math.max(1, ms);
	return Math.max(was, up ? Math.min(hitMs, was + by * air) : was + by, s.fall?.ms ?? 0);
}

/** Whether `s`, killed, is still up in the air. */
const drops = (s: Scout): boolean =>
	!!s.drop || s.flight?.phase === 'air' || !!(s.royal && s.flight);
/** Whether it was killed down in the ground, where there is nothing to fall. */
const dug = (s: Scout): boolean => !!s.trooper && s.trooper.sunk >= 1;

/** `run` with each of `went` that was killed a step further over, and whose bodies hit the ground. */
export function bodiesFall(
	run: Run,
	went: readonly ScoutStep[]
): { readonly run: Run; readonly crashes: readonly InvidCrash[] } {
	const falls = new Map<number, Fall>();
	const crashes: InvidCrash[] = [];
	for (const { scout } of went) {
		if (scoutUp(scout) || scout.enforcer || scout.fall?.hit || dug(scout)) continue;
		const who = (scout.kind ?? 'scout') as InvidCrash['who'];
		const { hitMs, air, ahead } = BODY_FALL[who];
		const up = drops(scout);
		const ms = Math.min(hitMs, (scout.fall?.ms ?? 0) + STEP_MS * (up ? air : 1));
		const hit = ms >= hitMs && !up;
		falls.set(scout.id, { ms, hit });
		if (hit) crashes.push({ who, at: outOf(scout, { x: 0, y: 0, z: ahead }) });
	}
	if (!falls.size) return { run, crashes };
	const scouts = run.scouts!.map((s) => {
		const fall = falls.get(s.id);
		return fall ? { ...s, fall } : s;
	});
	return { run: { ...run, scouts }, crashes };
}
