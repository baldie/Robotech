/**
 * The cassette's song (#450), heard from the stereo. Its recording,
 * `minmei_song_1` (#524, #569), was removed in #2161 (CutList.md): the slot
 * is silent until David's replacement, and core keeps the tape's timing.
 * ui/cassetteAudio streams whatever fills it;
 * this says how loud and to which side it is from the camera, and how far the
 * soundtrack ducks under it. Engine-free. Every number is a guess.
 */
import { clamp, cross, dot, length, sub, type Vec3 } from '../math';
import type { Ear } from './intruder';

/**
 * The song's length (s): the removed `minmei_song_1` was 6 min 30 s (#2161
 * keeps the tape's timing, so the boombox and the foes' reactions do not move). The song plays once in full, then stops (#1969), so core ends it
 * on the sim clock after this long (core/cassette `songMs`).
 */
export const MINMEI_SONG_SECONDS = 390;

/** How it is heard from the stereo. */
export const SONG_VOICE = {
	/**
	 * The song's level at the stereo, against the rest of the mix (0-1). The
	 * recording (folded to mono, -13.2 LUFS) at 0.28 is about -22 LUFS beside
	 * the stereo: 3 dB over the placeholder it replaced, under Battle
	 * Stations' -14.8 undimmed, over it once ducked.
	 */
	level: 0.28,
	/** Metres off at which it is at half its level. */
	halfAt: 70,
	/** It fades out from here to nothing at `farthest` (m): its earshot, about. */
	fadeFrom: 650,
	farthest: 900,
	panWidth: 0.6,
	/**
	 * How far the soundtrack dips with the song at its full level: to 0.2
	 * (-14 dB) beside the stereo, back to full by its earshot. Two songs at
	 * once are noise; the one in the street is the one that matters.
	 */
	duck: 0.8
} as const;

/** 1 near the stereo, half at `halfAt`, fading to nothing at `farthest`. */
export function songFalloff(distance: number): number {
	const v = SONG_VOICE;
	const roll = v.halfAt / (v.halfAt + Math.max(0, distance));
	const fade =
		distance <= v.fadeFrom
			? 1
			: Math.max(0, 1 - (distance - v.fadeFrom) / (v.farthest - v.fadeFrom));
	return roll * fade;
}

/** How far `at` is from the camera, and to which side (-1 left .. 1 right). */
function heardFrom(at: Vec3, ear: Ear): { distance: number; side: number } {
	const d = sub(at, ear.eye);
	const distance = length(d);
	const r = cross(ear.up, sub(ear.target, ear.eye));
	const rl = length(r);
	const side = distance > 1e-6 && rl > 1e-9 ? dot(r, d) / (rl * distance) : 0;
	return { distance, side };
}

/** Its level and pan from the camera (`ear`): silent with no ear. */
export function songVoice(at: Vec3, ear: Ear | null): { gain: number; pan: number } {
	if (!ear) return { gain: 0, pan: 0 };
	const { distance, side } = heardFrom(at, ear);
	return { gain: SONG_VOICE.level * songFalloff(distance), pan: SONG_VOICE.panWidth * side };
}

/**
 * Within this (m) of the camera the disc's insert click (#881) is heard at its
 * full level; past it, as 1/distance. The pilot is at arm's length from the
 * boombox when it goes in and the camera a few metres behind, so it is full.
 */
export const INSERT_NEAR = 6;

/**
 * The disc's insert click (#881) from the camera: its scale (0..1 of
 * FILM_USES.discInsert) and pan, at the boombox like the song. Silent with no ear.
 */
export function insertVoice(at: Vec3, ear: Ear | null): { scale: number; pan: number } {
	if (!ear) return { scale: 0, pan: 0 };
	const { distance, side } = heardFrom(at, ear);
	return { scale: INSERT_NEAR / Math.max(distance, INSERT_NEAR), pan: SONG_VOICE.panWidth * side };
}

/** The soundtrack's volume (0-1) while the song is heard at `gain` (songVoice's). */
export function musicDuck(gain: number): number {
	return 1 - SONG_VOICE.duck * clamp(gain / SONG_VOICE.level, 0, 1);
}
