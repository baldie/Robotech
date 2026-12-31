/**
 * The pilot in something's hands (#4073): held up off the ground, dropped out of
 * it, or thrown, landing on their back or their stomach and getting up again.
 * What took hold of them says so on its own record (earth/trooperGrab); this is
 * the pilot's side of it, on theirs (`Pilot.tossed`), stepped by `stepPilot`.
 *
 * All through it the look is theirs and nothing else is. A throw flies as a jump
 * does, stopped by the walls, props, cars and foes a runner meets, and slides on
 * the ground as the rider off the Cyclone does (./pilot `SLIDE`).
 *
 * Which way up they land goes by which way they faced: thrown backward they come
 * down on their back, thrown forward on their stomach.
 *
 * Taste call (taste:pacing): every number is a guess, not yet seen by David.
 */
import type { Vec3 } from '../math';

export const TOSSED = {
	/** Drawn to where they are held at this speed (m/s). */
	lift: 9,
	/** They lie there this long (ms), and take this long to get up. */
	lieMs: 1100,
	riseMs: 450
} as const;

export type Landed = 'back' | 'front';

export interface Tossed {
	/** `held`: in its hands. `dropped`: let go of, falling onto their feet. `thrown`: in the air. `down`: landed, till they are up. */
	readonly how: 'held' | 'dropped' | 'thrown' | 'down';
	/** Ms so far of `how`. */
	readonly ms: number;
	/** Held: where their soles are drawn to. */
	readonly at?: Vec3;
	/** Thrown: which side they land on. */
	readonly side?: Landed;
	/** The landing's harm is still to be done (earth/trooperGrab `landedHarm`). */
	readonly hurts?: true;
}

/** Which side they lie on now, or null: not down, or on the way up. */
export const lyingOn = (_tossed: Tossed | undefined): Landed | null => null;
