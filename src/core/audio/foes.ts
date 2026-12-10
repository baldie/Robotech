/**
 * The city foes' sounds (#482): the intruder's and every wave foe's guns, and
 * their joints as they turn. Engine-free; src/ui/filmAudio.ts plays what this
 * says on the engine's bus, so the Sound mute and the hidden-tab suspend
 * cover both.
 *
 * - Guns: each burst of a foe's pulse guns (guide/roam, the round that
 *   `opens` it) plays one take of David's machine-gun fire at the foe, the
 *   two takes in turn. The player's gun pod (#220) opens every burst on
 *   `gunfire`, so the foes take `machine_gun`, which the player never plays,
 *   and `machine_gun_fire`, which the player only reaches a second into a
 *   held burst: a foe's burst never starts the way the player's does.
 * - Actuator: a sharp turn, a pivot or an aim swung (guide/creak) plays
 *   David's actuator at the foe, the transform's sound.
 *
 * Both fall off with distance by the city's law (core/audio/city
 * CITY_DISTANCE: half level at `halfAt`, duller with range), pan to the
 * foe's side as the intruder's flight does, and cap their voices
 * (FOE_SOUND). `?foesound=off` silences both, `?foesound=<dB>` trims them
 * (debug and checks only).
 *
 * Taste call (taste:audio): the levels, ranges, caps and takes are guesses.
 */
import type { Vec3 } from '../math';
import { ROAM } from '../guide/roam';
import { CITY_DISTANCE } from './city';
import { FILM_USES, filmGain, FOOTSTEP_OFFSET, type FilmClip } from './film';
import { pickLevel } from './engine';
import { voiceAt, type Ear } from './intruder';

export type FoeSoundKind = 'gun' | 'actuator' | 'step';

/** Something a foe did that is heard: a burst opened, or a turn started, at `at`. */
export interface FoeHeard {
	readonly kind: FoeSoundKind;
	readonly at: Vec3;
}

/** Seconds a foe's burst lasts: its rounds (guide/roam ROAM), and a breath of tail. */
const BURST_S = (ROAM.burstRounds * ROAM.roundMs) / 1000 + 0.05;

/**
 * The foes' gun takes, in turn: the steady stretch of each clip (the same
 * envelopes as core/audio/film PLAYER_GUN), one burst long. machine_gun's
 * 0.2 s lead-in is skipped, so the sound starts with the first round.
 */
export const FOE_GUN: readonly { clip: FilmClip; from: number; seconds: number }[] = [
	{ clip: 'machine_gun', from: 0.2, seconds: BURST_S },
	{ clip: 'machine_gun_fire', from: 0.05, seconds: BURST_S }
];

export const FOE_SOUND = {
	gun: {
		/** Gunfire carries: further out than this (m) it is not worth a voice. */
		farthest: 900,
		/** Bursts sounding at once, across every foe. */
		voices: { desktop: 3, lowPower: 2 },
		/** Bursts opening closer together than this (ms) are one. */
		gapMs: 90
	},
	actuator: {
		/** A joint is a close sound: past this (m), nothing. */
		farthest: 350,
		voices: { desktop: 2, lowPower: 1 },
		/** Across every foe, turns closer together than this (ms) are one (each foe has its own gap, guide/creak). */
		gapMs: 250
	},
	/** A battle pod's footfall (#448): heavy, but it does not carry like gunfire. */
	step: {
		farthest: 500,
		voices: { desktop: 2, lowPower: 1 },
		gapMs: 120
	}
} as const;

/** One sound to play. `gain` is linear, before the `?film=` trim; `offset` and `duration` are seconds of the clip. */
export interface FoePlay {
	readonly kind: FoeSoundKind;
	readonly clip: FilmClip;
	readonly gain: number;
	readonly pan: number;
	readonly rate: number;
	readonly offset: number;
	/** Absent: to the clip's end. */
	readonly duration?: number;
}

export interface FoeSoundState {
	/** Bursts sounded so far: which take is next. */
	readonly gunTurn: number;
	/** When each kind last sounded, ms. */
	readonly lastMs: Readonly<Record<FoeSoundKind, number>>;
}

export const FOE_SOUND_IDLE: FoeSoundState = {
	gunTurn: 0,
	lastMs: { gun: -Infinity, actuator: -Infinity, step: -Infinity }
};

/** 0-1: the city's law (core/audio/city), and nothing past `farthest`. */
export function foeFalloff(distance: number, farthest: number): number {
	if (!(distance >= 0) || distance > farthest) return 0;
	return CITY_DISTANCE.halfAt / (CITY_DISTANCE.halfAt + distance);
}

/**
 * Takes what the foes did at `nowMs`, heard from `ear`, and says what plays.
 * Nearest first, so a cap or a gap drops the far ones. `level` is the
 * `?foesound=` trim; `random` (0..1) jitters the pitch.
 */
export function hearFoes(
	state: FoeSoundState,
	nowMs: number,
	heard: readonly FoeHeard[],
	ear: Ear | null,
	level = 1,
	random: () => number = Math.random
): { state: FoeSoundState; plays: FoePlay[] } {
	if (!ear || !(level > 0) || !heard.length) return { state, plays: [] };
	const near = heard
		.map((h) => ({
			h,
			d: Math.hypot(h.at.x - ear.eye.x, h.at.y - ear.eye.y, h.at.z - ear.eye.z)
		}))
		.sort((a, b) => a.d - b.d);
	let { gunTurn } = state;
	const lastMs = { ...state.lastMs };
	const plays: FoePlay[] = [];
	for (const { h, d } of near) {
		const spec = FOE_SOUND[h.kind];
		const fall = foeFalloff(d, spec.farthest);
		if (fall <= 0 || nowMs - lastMs[h.kind] < spec.gapMs) continue;
		lastMs[h.kind] = nowMs;
		const take =
			h.kind === 'gun'
				? FOE_GUN[gunTurn++ % FOE_GUN.length]!
				: h.kind === 'step'
					? { clip: 'mech_footstep' as const, from: FOOTSTEP_OFFSET }
					: { clip: 'actuator' as const };
		const use =
			h.kind === 'gun'
				? FILM_USES.foeGun
				: h.kind === 'step'
					? FILM_USES.foeStep
					: FILM_USES.foeActuator;
		const far = Math.min(1, d / 200);
		plays.push({
			kind: h.kind,
			clip: take.clip,
			gain: filmGain(take.clip, use.lufs) * fall * level,
			pan: voiceAt(h.at, ear).pan,
			rate: (1 - CITY_DISTANCE.dullBy * far) * (1 + (random() * 2 - 1) * CITY_DISTANCE.rateJitter),
			offset: 'from' in take ? take.from : 0,
			...('seconds' in take ? { duration: take.seconds } : {})
		});
	}
	return { state: { gunTurn, lastMs }, plays };
}

/**
 * Whether a new voice of `gain` may sound with `sounding` (their gains) at a
 * cap of `cap`: -1 to play, the index of the quietest to let go for it, or
 * null when every one sounding is louder.
 */
export function admitVoice(sounding: readonly number[], gain: number, cap: number): number | null {
	if (sounding.length < cap) return -1;
	let quietest = -1;
	for (let i = 0; i < sounding.length; i++)
		if (quietest < 0 || sounding[i]! < sounding[quietest]!) quietest = i;
	return quietest >= 0 && sounding[quietest]! < gain ? quietest : null;
}

/** Reads `foesound=off` (null) or `foesound=<dB>` (a trim); anything else is unity. */
export function pickFoeSound(search: string): number | null {
	return pickLevel(search, 'foesound');
}
