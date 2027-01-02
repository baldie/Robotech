/**
 * When the battle's music gives way to the Invid's own song at their hive (#4520): once
 * somebody has been about it, or in it, for long enough. A quick pass changes nothing.
 *
 * It is where the player is and for how long, and no more: going in or out by a door does not
 * start the count again. The crossfade is ui/hallucinationAudio's, which has the song.
 *
 * Engine-free, on the fixed tick. Taste call (taste:audio): every number is a guess, not yet
 * heard by David.
 */
import { HIVE_REACH } from '../earth/hiveRing';
import type { Vec3 } from '../math';

export const HIVE_MUSIC = {
	/** About the hive is this near its middle on plan (m), out to the last of the flowers by its ways in... */
	near: HIVE_REACH + 21,
	/** ...and no higher up than this (m): over the dome, a jet is still at it. */
	up: 90,
	/** This long there (ms) before the music turns. */
	lingerMs: 20_000,
	/** Gone from there, it has all run out after this long (ms): only then does the battle's own come back. */
	leaveMs: 8000
} as const;

export interface HiveLinger {
	/** How long the player has been about the hive (ms), up to `lingerMs`; it runs out once they leave. */
	readonly ms: number;
	/** They have been there long enough, and have not been gone for long. */
	readonly on: boolean;
}

export const NO_LINGER: HiveLinger = { ms: 0, on: false };

/** `was` a step of `dtMs` on, with the player at `at` and the hive, if there is one, at `hive`. */
export function stepHiveLinger(
	was: HiveLinger,
	hive: { readonly x: number; readonly z: number } | undefined,
	at: Vec3,
	dtMs: number
): HiveLinger {
	const { near, up, lingerMs, leaveMs } = HIVE_MUSIC;
	const there = !!hive && at.y < up && Math.hypot(at.x - hive.x, at.z - hive.z) < near;
	if (!there && was.ms === 0) return NO_LINGER;
	const by = there ? dtMs : (-dtMs * lingerMs) / leaveMs;
	const ms = Math.min(lingerMs, Math.max(0, was.ms + by));
	return { ms, on: was.on ? ms > 0 : ms >= lingerMs };
}
