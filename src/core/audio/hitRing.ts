/**
 * Hits ring (#3128): the player's gun pod heard landing on a foe, a glassy
 * tick while its shield holds and a heavy clank on bare metal. Core says when
 * and where rounds land (`RunStep.gun.landed`); `stepHitRing` paces them on the
 * fixed tick, the gun being faster than an ear can follow, and says how loud
 * and on which side. src/ui/hitRingAudio only plays it. Feeds nothing back.
 *
 * Taste call (taste:audio): every number here is a guess, cheap to change.
 * Engine-free.
 */
import type { RoundsLanded } from '../gun/gun';
import { length, sub, type Vec3 } from '../math';
import { alarmVoice } from './carAlarm';
import type { CityClip } from './city';
import type { Ear } from './intruder';

export const HIT_RING = {
	/** Never two closer together than this, ms of sim time: eight a second. */
	gapMs: 125,
	/** Sounding at once, at most. */
	voices: 2,
	/**
	 * Metres at which one is at half its level, and past which it is not heard.
	 * The city's law (core/audio/city), carrying further than a round on a wall:
	 * foes are fought from blocks away, and the gun reaches 900 m.
	 */
	halfAt: 120,
	farthest: 900,
	/** David's car crunches, taking turns, slowed for weight and cut short. */
	clank: {
		clips: ['car_damage_1', 'car_damage_2'] as const satisfies readonly CityClip[],
		/** At the ear, before distance: under the player's gun (-19, core/audio/film). */
		lufs: -21,
		rate: 0.8,
		/** Held this long (s), then faded over this long. */
		holdS: 0.09,
		fadeS: 0.12
	},
	/** The shield's tick, synthesised: two high tones out of tune with each other, gone in `fadeS`. */
	tick: { hz: [3100, 4730], gain: 0.13, fadeS: 0.07 }
} as const;

export interface HitRingState {
	/** Sim ms since the last one; null before any. */
	readonly sinceMs: number | null;
	/** Clanks so far: the clips take turns on it. */
	readonly clanks: number;
}

export const HIT_RING_IDLE: HitRingState = { sinceMs: null, clanks: 0 };

/** One to play. */
export interface HitRing {
	readonly on: RoundsLanded['on'];
	/** Its distance's share of the level, 0..1. */
	readonly near: number;
	/** Left (-1) to right (1). */
	readonly pan: number;
	/** Which of the clank's clips. */
	readonly take: number;
}

/** What is left of a hit's level `distance` metres off: half at `halfAt`, none past `farthest`. */
export function ringFalloff(distance: number): number {
	return distance <= HIT_RING.farthest ? HIT_RING.halfAt / (HIT_RING.halfAt + distance) : 0;
}

/**
 * One fixed step of `dtMs`: the foes the rounds `landed` on, heard from `ear`
 * (null: nobody listening). The nearest is heard; one inside the gap is
 * dropped, never held.
 */
export function stepHitRing(
	state: HitRingState,
	landed: readonly RoundsLanded[],
	ear: Ear | null,
	dtMs: number
): { readonly state: HitRingState; readonly ring: HitRing | null } {
	const sinceMs = state.sinceMs === null ? null : state.sinceMs + dtMs;
	const quiet = { state: { ...state, sinceMs }, ring: null };
	if (!ear || !landed.length || (sinceMs ?? Infinity) < HIT_RING.gapMs) return quiet;
	const far = (at: Vec3) => length(sub(at, ear.eye));
	const hit = landed.reduce((a, b) => (far(b.at) < far(a.at) ? b : a));
	const near = ringFalloff(far(hit.at));
	if (near <= 0) return quiet;
	return {
		state: { sinceMs: 0, clanks: state.clanks + (hit.on === 'hull' ? 1 : 0) },
		ring: {
			on: hit.on,
			near,
			pan: alarmVoice(hit.at, ear).pan,
			take: state.clanks % HIT_RING.clank.clips.length
		}
	};
}

/** `?hitring=on`: off unless asked for. */
export function pickHitRing(search: string): boolean {
	return new URLSearchParams(search).get('hitring')?.trim().toLowerCase() === 'on';
}
