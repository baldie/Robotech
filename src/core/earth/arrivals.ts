/**
 * How each of the Invid arrives out of the sky on Earth (#3431; ./skyfall has the
 * design and steps it), and how one on its way down looks. On its own, since what
 * draws them reads it and wants none of the rest.
 *
 * Engine-free, no state. Every number is a guess, not yet seen by David.
 */
import { clamp } from '../math';
import type { Scout } from './scout';
import type { InvidKind } from './tremors';

export interface Arrival {
	/** From its light coming on to its feet on the sand (ms). */
	readonly ms: number;
	/** How big its light is, against a Scout's. */
	readonly light: number;
	/** What it does once it is down: sets off on its feet, digs in out of sight in a puff of sand, or never lands at all. */
	readonly then: 'walks' | 'digs' | 'flies';
	/** A hit does not bring it down: only being killed does. */
	readonly tough?: true;
	/** It may be looking for the player already on its way. */
	readonly aware?: true;
}

/** How each of them arrives. That the Enforcer's landing alone shakes the ground, sand or not, is ./tremors'. */
export const ARRIVALS: Readonly<Record<InvidKind, Arrival>> = {
	scout: { ms: 30_000, light: 1, then: 'walks' },
	soldier: { ms: 30_000, light: 0.7, then: 'walks' },
	shockTrooper: { ms: 30_000, light: 1.3, then: 'digs' },
	enforcer: { ms: 38_000, light: 2.5, then: 'walks', tough: true },
	royalCommand: { ms: 30_000, light: 1.6, then: 'flies', tough: true, aware: true }
};

export type SkyFlight = NonNullable<Scout['flight']> & {
	readonly sky: NonNullable<NonNullable<Scout['flight']>['sky']>;
};
/** `s`'s way down out of the sky, its feet just down among it; null for any other. */
export const skyOn = (s: Scout): SkyFlight | null =>
	s.flight?.sky ? (s.flight as SkyFlight) : null;

/** Whether it is on its way down out of the sky. */
export const inSky = (s: Scout): boolean => !!skyOn(s) && s.flight!.phase === 'air';
/** Its light takes this long to come on (ms), and its body is seen from this share of the way down. */
const LIGHT = { onMs: 2500, body: 0.5 } as const;
const smooth = (k: number) => k * k * (3 - 2 * k);
/** How one on its way down is to be drawn; null for any other. */
export function skyLook(s: Scout): {
	/** 0 to 1: how far its light has come on. */
	readonly on: number;
	/** 0 to 1: how much of a star that is, and no longer a ball near by. */
	readonly star: number;
	/** 0 to 1: how it flares as the body comes out of it. */
	readonly flare: number;
	/** Its body is out of the light. */
	readonly body: boolean;
} | null {
	const f = skyOn(s);
	if (!f || f.phase !== 'air') return null;
	const down = f.ms / Math.max(1, f.ms + f.sky.leftMs);
	const flare = smooth(1 - clamp(Math.abs(down - LIGHT.body) / 0.35, 0, 1));
	return {
		on: smooth(clamp(f.ms / LIGHT.onMs, 0, 1)),
		star: 1 - smooth(clamp((down - LIGHT.body) / (1 - LIGHT.body), 0, 1)),
		flare,
		body: down >= LIGHT.body
	};
}
/** Those of `invid` that are more than a light in the sky yet: whose bodies are to be drawn. */
export const shapesOf = (invid: readonly Scout[]): readonly Scout[] =>
	invid.filter((s) => skyLook(s)?.body !== false);
