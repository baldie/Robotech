/**
 * The decoy (#2900; the design is #2746): a cell of Protoculture cracked and
 * thrown, that the Invid feel as they feel a running engine (./feel).
 *
 * Engine-free. Every number is Scout's pick or the builder's guess
 * (taste:pacing), not yet seen by David.
 */
import type { Vec3 } from '../math';

export const DECOY = {
	/** It leaves the hand at this (m/s), this much over the look (radians). */
	speed: 15,
	loft: 0.3,
	/** It calls this long once cracked (ms). */
	callMs: 10_000,
	/** No throw this near the Cyclone's side (m): there a hold is a press that came too early to fill the tank. */
	bike: 3
} as const;

export type DecoyTuning = { readonly [K in keyof typeof DECOY]: number };

/** One thrown. */
export interface ThrownCell {
	readonly id: number;
	/** Its foot, and where that was a step back, to draw it between steps. */
	readonly at: Vec3;
	readonly before: Vec3;
	readonly yaw: number;
	/** m/s, while it is in the air; absent once it lies still. */
	readonly v?: Vec3;
	/** The run's clock (ms) as it left the hand, and as it first struck something: cracked, it calls from then. */
	readonly thrownAt: number;
	readonly crackedAt?: number;
}

/** Whether the Invid can feel it now. */
export const calling = (_c: ThrownCell, _clock: number, _t: DecoyTuning = DECOY): boolean => false;
