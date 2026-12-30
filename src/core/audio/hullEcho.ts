/**
 * Hull echo (#3129): in Macross City the big blasts (a Zentraedi down, a Heavy
 * Rocket, a building falling) come back off the SDF-1's hull seconds later,
 * from its ceiling and its two long walls, each return later, quieter and
 * duller. The blast itself is untouched. `stepHullEcho` counts the returns down
 * on the fixed tick, so a pause holds them, and says how each one sounds;
 * ui/filmAudio plays the same clip again. Feeds nothing back.
 *
 * Taste call (taste:audio): heard and kept by David, every number here with
 * it (#3289). Engine-free.
 */
import { blastFalloff } from '../city/carBlast';
import { CITY } from '../city/layout';
import { length, sub, type Vec3 } from '../math';
import { alarmVoice } from './carAlarm';
import { FILM_USES, clipEnd, clipStart } from './film';
import type { Ear } from './intruder';

export const HULL_ECHO = {
	/** Sound's speed in air, m/s. */
	speed: 343,
	/** A return sooner than this (s) would pass for a second blast: that surface stays silent. */
	soonestS: 1.2,
	/**
	 * The way there and back (m) that is heard at the use's own level
	 * (FILM_USES.hullEcho): the street to the ceiling and down. A longer one
	 * fades by `fade`, the power of how much longer it is.
	 */
	reference: 2 * CITY.ceiling,
	fade: 1.5,
	/** The low-pass corner (Hz) over that way; it falls as the way grows. */
	cutoffHz: 700,
	/** Played a little slow, so lower than the blast. */
	rate: 0.85
} as const;

/** The film use a blast sounded as, whose clip comes back: a kill's and a Heavy Rocket's are one. */
export type BangUse = 'kill' | 'buildingBlast';

export interface Bang {
	readonly of: BangUse;
	readonly at: Vec3;
}

/** One return to play. */
export interface HullEcho {
	readonly of: BangUse;
	/** Its share of the use's level, 0..1. */
	readonly level: number;
	/** Left (-1) to right (1). */
	readonly pan: number;
	readonly cutoffHz: number;
	readonly rate: number;
}

interface Return extends Omit<HullEcho, 'pan'> {
	/** Where it seems to come from: the blast mirrored in the surface. */
	readonly from: Vec3;
	/** Sim ms until it is heard. */
	readonly inMs: number;
}

export interface HullEchoState {
	/** The set still to come, soonest first. */
	readonly coming: readonly Return[];
	/** Sim ms until the last of the set has died away: 0 when a new blast may echo. */
	readonly busyMs: number;
}

export const HULL_ECHO_IDLE: HullEchoState = { coming: [], busyMs: 0 };

/** How loud the blast itself is at `ear`: a kill always at full (ui/filmAudio), a building by its distance. */
const loudness = (bang: Bang, ear: Ear) =>
	bang.of === 'kill' ? 1 : blastFalloff(length(sub(bang.at, ear.eye)));

/** `bang`'s returns to `ear`: off the ceiling and both long walls, soonest first. */
function returns(bang: Bang, ear: Ear): Return[] {
	const { at, of } = bang;
	const loud = loudness(bang, ear);
	return [
		{ ...at, y: 2 * CITY.ceiling - at.y },
		{ ...at, z: 2 * CITY.z0 - at.z },
		{ ...at, z: 2 * CITY.z1 - at.z }
	]
		.map((from) => {
			const way = length(sub(from, ear.eye));
			const nearer = Math.min(1, HULL_ECHO.reference / way);
			return {
				of,
				from,
				inMs: (1000 * way) / HULL_ECHO.speed,
				level: loud * nearer ** HULL_ECHO.fade,
				cutoffHz: HULL_ECHO.cutoffHz * nearer,
				rate: HULL_ECHO.rate
			};
		})
		.filter((r) => r.level > 0 && r.inMs >= 1000 * HULL_ECHO.soonestS)
		.sort((a, b) => a.inMs - b.inMs);
}

/** How long a return of `of` sounds, ms: the longest take in that use's turns. */
function ringMs(of: BangUse): number {
	const longest = Math.max(...FILM_USES[of].clips.map((c) => clipEnd(c) - clipStart(c)));
	return (1000 * longest) / HULL_ECHO.rate;
}

/**
 * One fixed step of `dtMs`: the blasts since the last (`bangs`), heard from
 * `ear` (null: nobody listening), `inHold` whether this is the SDF-1's city.
 * One set at a time: a blast while one is still coming back or dying away joins
 * it and adds nothing, and of several in a step the loudest echoes.
 */
export function stepHullEcho(
	state: HullEchoState,
	bangs: readonly Bang[],
	inHold: boolean,
	ear: Ear | null,
	dtMs: number
): { readonly state: HullEchoState; readonly echoes: readonly HullEcho[] } {
	if (!inHold || !ear) return { state: HULL_ECHO_IDLE, echoes: [] };
	if (state.busyMs <= 0) {
		if (!bangs.length) return { state, echoes: [] };
		const loudest = bangs.reduce((a, b) => (loudness(b, ear) > loudness(a, ear) ? b : a));
		const coming = returns(loudest, ear);
		const last = coming.at(-1);
		return {
			state: last ? { coming, busyMs: last.inMs + ringMs(loudest.of) } : HULL_ECHO_IDLE,
			echoes: []
		};
	}
	const coming = state.coming.map((r) => ({ ...r, inMs: r.inMs - dtMs }));
	return {
		state: {
			coming: coming.filter((r) => r.inMs > 0),
			busyMs: Math.max(0, state.busyMs - dtMs)
		},
		// Its side is the ear's as it arrives: the player has turned since the blast.
		echoes: coming
			.filter((r) => r.inMs <= 0)
			.map(({ of, level, cutoffHz, rate, from }) => ({
				of,
				level,
				cutoffHz,
				rate,
				pan: alarmVoice(from, ear).pan
			}))
	};
}

/** `?hullecho=off` (#3129, standard since #3289): `view`, the kill switch: the blasts do not come back. */
export function pickHullEcho(search: string): boolean {
	const raw = new URLSearchParams(search).get('hullecho')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}
