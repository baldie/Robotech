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
 * - Step: a battle pod's footfall (#448) plays the Guardian's own footstep,
 *   made lower and heavier (POD_STEP, #647 by David's verdict B on #611), so
 *   an enemy's step never reads as your own. `?podstep=off` plays the plain
 *   footstep (debug kill switch).
 *
 * - On foot (#960, David's direct call): a foe's footfall heard by the pilot
 *   out of the machine is the film's mech_footstep itself (ONFOOT_STEP),
 *   very loud up close, a heavy thud over the guns, falling off with
 *   distance, its peak held under full scale. In the machine it is as above.
 *
 * - Cannon and jump (#728): a foe's impact cannon firing its pair plays
 *   David's heavy laser beam; a battle pod jumping on its sole thrusters, his
 *   two mech jumps in turn. Both at the foe, by the same law.
 *
 * David's cleaner effects (#728) took over the guns (his two single laser
 * shots, one a burst, in turn: the foes' pulse guns are lasers), the joints
 * (mech_gun_movement) and the step (mech_footstep_clean). `?newsfx=off`
 * (core/audio/film PREVIOUS_SFX) plays the film's, and no cannon or jump.
 *
 * Taste call (taste:audio): the levels, ranges, caps and takes are guesses.
 */
import type { Vec3 } from '../math';
import { ROAM } from '../guide/roam';
import { CITY_DISTANCE } from './city';
import {
	FILM_CLIPS,
	FOOTSTEP_OFFSET,
	NEW_SFX,
	clipEnd,
	clipStart,
	filmGain,
	type FilmClip,
	type FilmSet,
	type FilmUseName
} from './film';
import { pickLevel } from './engine';
import { voiceAt, type Ear } from './intruder';

export type FoeSoundKind = 'gun' | 'actuator' | 'step' | 'cannon' | 'jump' | 'chatter';

/** Which film use each kind plays (core/audio/film FILM_USES). */
export const FOE_USE: Readonly<Record<FoeSoundKind, FilmUseName>> = {
	gun: 'foeGun',
	actuator: 'foeActuator',
	step: 'foeStep',
	cannon: 'foeCannon',
	jump: 'foeJump',
	chatter: 'foeChatter'
};

/** Something a foe did that is heard: a burst opened, or a turn started, at `at`. */
export interface FoeHeard {
	readonly kind: FoeSoundKind;
	readonly at: Vec3;
	/** How loud, as a share of its kind's level (#971 S4: a footfall by its weight, core/body/stomp). Absent: 1. */
	readonly loud?: number;
	/**
	 * A call-out's voice (#1462, core/audio/miriyaVoice chatterClip): the clip
	 * its CHATTER_TAKES seek into. Absent: zentradi_chatter_low.
	 */
	readonly clip?: FilmClip;
}

/** Seconds a foe's burst lasts: its rounds (guide/roam ROAM), and a breath of tail. */
const BURST_S = (ROAM.burstRounds * ROAM.roundMs) / 1000 + 0.05;

/** One take of a clip: from (s into the file), and how long; to the clip's end if absent. */
export interface FoeTake {
	readonly clip: FilmClip;
	readonly from: number;
	readonly seconds?: number;
}

/** The whole sound of `clip`: from its start, and to its end where the file runs on past it. */
function wholeTake(clip: FilmClip): FoeTake {
	const from = clipStart(clip);
	const end = clipEnd(clip);
	return end < FILM_CLIPS[clip].seconds ? { clip, from, seconds: end - from } : { clip, from };
}

/**
 * The foes' gun takes, in turn (#728): David's two single laser shots, each
 * whole from its first sound, one a burst.
 */
export const FOE_GUN: readonly FoeTake[] = NEW_SFX.uses.foeGun.clips.map(wholeTake);

/**
 * The film's gun takes before #728, for `?newsfx=off`: the steady stretch of
 * each clip (the same envelopes as core/audio/film PREVIOUS_GUN_TAKES), one
 * burst long. machine_gun's 0.2 s lead-in is skipped, so the sound starts
 * with the first round.
 */
export const PREVIOUS_FOE_GUN: readonly FoeTake[] = [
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
	},
	/** The impact cannon's pair (#728): it carries like gunfire; the pair is one. */
	cannon: {
		farthest: 900,
		voices: { desktop: 2, lowPower: 1 },
		gapMs: 300
	},
	/** A battle pod's jump (#728): its thrusters, carrying a little further than its feet. */
	jump: {
		farthest: 600,
		voices: { desktop: 2, lowPower: 1 },
		gapMs: 200
	},
	/**
	 * An intruder calling to the others (#1257): one voice at a time, and none
	 * within `gapMs` of the last, across every foe, so a wave spotting you at
	 * once is one call-out and the radio never runs on. A voice over its
	 * loudspeaker carries less than gunfire.
	 */
	chatter: {
		farthest: 400,
		voices: { desktop: 1, lowPower: 1 },
		gapMs: 8000
	}
} as const;

/**
 * The call-outs in zentradi_chatter_low (#1257, #1588): six stretches David's 30 s of
 * chatter was cut to, each a phrase between the recording's own pauses
 * (from 0, 2.25, 3.45, 8.03, 10.05 and 12.08 s in the original), where each
 * starts in the shipped file and how long it runs. Played in turn, so the same
 * one never comes twice running.
 */
export const CHATTER_TAKES: readonly FoeTake[] = [
	{ clip: 'zentradi_chatter_low', from: 0, seconds: 2.15 },
	{ clip: 'zentradi_chatter_low', from: 2.4, seconds: 1.13 },
	{ clip: 'zentradi_chatter_low', from: 3.78, seconds: 2.27 },
	{ clip: 'zentradi_chatter_low', from: 6.3, seconds: 1.82 },
	{ clip: 'zentradi_chatter_low', from: 8.37, seconds: 1.95 },
	{ clip: 'zentradi_chatter_low', from: 10.57, seconds: 0.97 }
];

/** The order the call-outs come in: shuffled once, so neighbours in the file are not neighbours in play. */
const CHATTER_ORDER = [0, 3, 1, 4, 2, 5] as const;

/** The `turn`th call-out, in `clip`'s voice (#1462: each voice has the same call-outs at the same times). */
function chatterTake(turn: number, clip: FilmClip | undefined): FoeTake {
	const take = CHATTER_TAKES[CHATTER_ORDER[turn % CHATTER_ORDER.length]!]!;
	return clip ? { ...take, clip } : take;
}

/**
 * How a battle pod's step differs from the Guardian's (#647, #611 B): the same
 * mech_footstep, slower (lower; the player's stride plays at 1 and its landing
 * at film LANDING_RATE), through a low-pass that takes the click off the top,
 * and a little louder so the weight survives the filter. The numbers are a
 * guess at David's verdict (taste:audio, Taste.md).
 */
export const POD_STEP = {
	/** Playback rate, before the distance dulling and the jitter: about a fifth lower. */
	rate: 0.75,
	/** Low-pass corner, Hz. */
	lowpassHz: 900,
	/** Gain, dB, over the foeStep level. */
	gainDb: 2
} as const;

export type PodStep = typeof POD_STEP;

/** Reads `podstep=off` (null: the plain footstep); anything else is POD_STEP. */
export function pickPodStep(search: string): PodStep | null {
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return new URLSearchParams(search).get('podstep')?.trim().toLowerCase() === 'off'
		? null
		: POD_STEP;
}

/**
 * An intruder's footfall heard on foot (#960, David: "the footsteps should be
 * very loud mech_footstep.ogg"): the film's mech_footstep, not David's
 * cleaner take the machine hears, as heavy as POD_STEP makes a pod's (its rate
 * and low-pass), and loud. Within `near` it is at `lufs`, 4 LU over a foe's
 * guns (foeGun -18) and 7 over the Veritech's own feet (footfall -21); past
 * it, half by `halfAt` metres more, so a pod down the street is a thud and
 * one across the city a far knock. Its gain never takes the clip's sample
 * peak over `peakDb`, whatever the `?foesound=` trim, so it cannot clip alone
 * and leaves headroom for what plays with it (`npm run audio:check`).
 * Taste: the level is David's call; the ranges are guesses.
 */
export const ONFOOT_STEP = {
	take: { clip: 'mech_footstep', from: FOOTSTEP_OFFSET } as FoeTake,
	/** Integrated loudness up close, LUFS. */
	lufs: -14,
	/** Within this (m) of the ear it is at full level: a foot beside you (core/onfoot/footShake heavyRange). */
	near: 12,
	/** Metres past `near` at which it is at half. */
	halfAt: 30,
	/** The clip's sample peak never goes past this, dBFS. */
	peakDb: -3
} as const;

/** 0-1: an on-foot footfall's fall with distance (ONFOOT_STEP), nothing past `farthest`. */
export function onFootStepFalloff(
	distance: number,
	farthest: number = FOE_SOUND.step.farthest
): number {
	if (!(distance >= 0) || distance > farthest) return 0;
	const past = Math.max(0, distance - ONFOOT_STEP.near);
	return ONFOOT_STEP.halfAt / (ONFOOT_STEP.halfAt + past);
}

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
	/** A low-pass corner (Hz) to play through; absent, none. */
	readonly lowpass?: number;
}

export interface FoeSoundState {
	/** Bursts sounded so far: which take is next. */
	readonly gunTurn: number;
	/** Jumps sounded so far (#728): which of the two is next. */
	readonly jumpTurn?: number;
	/** Call-outs sounded so far (#1257): which of CHATTER_TAKES is next. */
	readonly chatterTurn?: number;
	/** When each kind last sounded, ms. */
	readonly lastMs: Readonly<Record<FoeSoundKind, number>>;
}

export const FOE_SOUND_IDLE: FoeSoundState = {
	gunTurn: 0,
	jumpTurn: 0,
	chatterTurn: 0,
	lastMs: {
		gun: -Infinity,
		actuator: -Infinity,
		step: -Infinity,
		cannon: -Infinity,
		jump: -Infinity,
		chatter: -Infinity
	}
};

/** 0-1: the city's law (core/audio/city), and nothing past `farthest`. */
export function foeFalloff(distance: number, farthest: number): number {
	if (!(distance >= 0) || distance > farthest) return 0;
	return CITY_DISTANCE.halfAt / (CITY_DISTANCE.halfAt + distance);
}

/**
 * Takes what the foes did at `nowMs`, heard from `ear`, and says what plays.
 * Nearest first, so a cap or a gap drops the far ones. `level` is the
 * `?foesound=` trim; `random` (0..1) jitters the pitch; `podStep` makes a
 * pod's step heavy (null with `?podstep=off`); `set` is which effects play
 * (#728, core/audio/film pickFilmSet): a kind its set has no sound for is
 * skipped. `afoot`: the pilot is out of the machine (#960), so a footfall is
 * ONFOOT_STEP's.
 */
export function hearFoes(
	state: FoeSoundState,
	nowMs: number,
	heard: readonly FoeHeard[],
	ear: Ear | null,
	level = 1,
	// eslint-disable-next-line robotech/no-wall-clock -- default draw for sound variety only; a seeded default would change which clips play
	random: () => number = Math.random,
	podStep: PodStep | null = POD_STEP,
	set: FilmSet = NEW_SFX,
	afoot = false
): { state: FoeSoundState; plays: FoePlay[] } {
	if (!ear || !(level > 0) || !heard.length) return { state, plays: [] };
	const near = heard
		.map((h) => ({
			h,
			d: Math.hypot(h.at.x - ear.eye.x, h.at.y - ear.eye.y, h.at.z - ear.eye.z)
		}))
		.sort((a, b) => a.d - b.d);
	let { gunTurn } = state;
	let jumpTurn = state.jumpTurn ?? 0;
	let chatterTurn = state.chatterTurn ?? 0;
	const lastMs = { ...FOE_SOUND_IDLE.lastMs, ...state.lastMs };
	const plays: FoePlay[] = [];
	for (const { h, d } of near) {
		const spec = FOE_SOUND[h.kind];
		const onFoot = afoot && h.kind === 'step';
		const fall = onFoot ? onFootStepFalloff(d, spec.farthest) : foeFalloff(d, spec.farthest);
		const use = set.uses[FOE_USE[h.kind]];
		if (!use.clips.length) continue;
		if (fall <= 0 || nowMs - lastMs[h.kind] < spec.gapMs) continue;
		lastMs[h.kind] = nowMs;
		const guns = set.fresh ? FOE_GUN : PREVIOUS_FOE_GUN;
		const take: FoeTake =
			h.kind === 'gun'
				? guns[gunTurn++ % guns.length]!
				: h.kind === 'chatter'
					? chatterTake(chatterTurn++, h.clip)
					: onFoot
						? ONFOOT_STEP.take
						: h.kind === 'step'
							? set.footstep
							: wholeTake(use.clips[h.kind === 'jump' ? jumpTurn++ % use.clips.length : 0]!);
		const far = Math.min(1, d / 200);
		const heavy = h.kind === 'step' ? podStep : null;
		const gain = onFoot
			? Math.min(
					filmGain(take.clip, ONFOOT_STEP.lufs) * fall * level * (h.loud ?? 1),
					10 ** ((ONFOOT_STEP.peakDb - FILM_CLIPS[take.clip].peakDb) / 20)
				)
			: filmGain(take.clip, use.lufs) *
				fall *
				level *
				(h.loud ?? 1) *
				(heavy ? 10 ** (heavy.gainDb / 20) : 1);
		plays.push({
			kind: h.kind,
			clip: take.clip,
			gain,
			pan: voiceAt(h.at, ear).pan,
			rate:
				(heavy?.rate ?? 1) *
				(1 - CITY_DISTANCE.dullBy * far) *
				(1 + (random() * 2 - 1) * CITY_DISTANCE.rateJitter),
			offset: take.from,
			...(take.seconds === undefined ? {} : { duration: take.seconds }),
			...(heavy ? { lowpass: heavy.lowpassHz } : {})
		});
	}
	return { state: { gunTurn, jumpTurn, chatterTurn, lastMs }, plays };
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
