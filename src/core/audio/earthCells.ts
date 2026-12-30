/**
 * Protoculture canisters and droplets on Earth, heard (#3457): David's own
 * recordings in place of Macross City's chime and the synthesised gather tone
 * (#3436), plus throwing and cracking a decoy (#2900). Engine-free: every
 * clip's loudness, non-repeating take order, droplet stream grouping, the
 * rising pour loop and spatial crack falloff. src/ui/earthCellAudio plays what
 * this says on the engine's bus, so the Sound mute, hidden-tab suspend and MIA
 * hush cover every one.
 *
 * Loaded with the sounds, on Earth only. What the page asks of the run each frame
 * is in ./earthPour: importing core/run's values here would split it out of the
 * first load's chunks and slow the first flight (#1432).
 *
 * David made no file for two of its moments, so both use the city's sounds
 * (#3480, A): a canister leaving the ground is a quick slice of the fly-by
 * whoosh (`CANISTER_FLY`), and a full tank is the Protoculture chime.
 *
 * Taste call (taste:audio): the recordings but the whoosh are David's; the
 * levels, the whoosh and its slice, droplet stream cooldown, pour pitch climb
 * and crack falloff are guesses, not yet heard by him.
 */
import { clamp, type Vec3 } from '../math';
import type { RunStep } from '../run';
import { alarmVoice } from './carAlarm';
import type { Ear } from './intruder';

/** Decibels `earth_canister_throw_2` is encoded down: the master peaks at 0.0 dBFS. */
export const EARTH_CELL_THROW_HEADROOM_DB = 3;

/**
 * Shipped one-shot clips as encoded (`assets/audio/sfx/<name>.ogg`), measured
 * with ffmpeg's ebur128 as heard on Web Audio's stereo output (mono clips
 * upmixed to stereo at unity, clips shorter than 400 ms padded for the 400 ms
 * gating window): integrated loudness, true peak and shipped length.
 */
export const EARTH_CELL_ONESHOTS = {
	earth_canister_pickup: { lufs: -24.2, peakDb: -4.4, seconds: 0.21 },
	earth_droplets: { lufs: -20.8, peakDb: -5.2, seconds: 0.78 },
	earth_canister_throw_1: { lufs: -20.6, peakDb: -1.4, seconds: 0.39 },
	earth_canister_throw_2: { lufs: -17.0, peakDb: -2.9, seconds: 0.465 },
	earth_canister_crack_1: { lufs: -18.8, peakDb: -9.1, seconds: 2.47 },
	earth_canister_crack_2: { lufs: -19.3, peakDb: -7.6, seconds: 1.635 }
} as const;

/** Shipped pouring loop (`assets/audio/sfx/earth_pour_loop.ogg`, mono, 2.688 s loop). */
export const EARTH_CELL_LOOP = {
	earth_pour_loop: { lufs: -35.5, peakDb: -14.8, seconds: 2.688 }
} as const;

export const EARTH_CELL_CLIPS = {
	...EARTH_CELL_ONESHOTS,
	...EARTH_CELL_LOOP
} as const;

export type EarthCellOneShot = keyof typeof EARTH_CELL_ONESHOTS;
export type EarthCellLoop = keyof typeof EARTH_CELL_LOOP;
export type EarthCellClip = keyof typeof EARTH_CELL_CLIPS;
export const EARTH_CELL_CLIP_NAMES = Object.keys(EARTH_CELL_CLIPS) as EarthCellClip[];

/**
 * A canister leaving the ground to come to the pilot: the airy middle of the
 * city's fly-by whoosh (`whoosh`, #228), played faster so it is a small whip of
 * air that lasts the flight (`PICKUP.flyMs`) and ends as the pickup clunk lands.
 * `lufs` and `peakDb` are the slice as played, measured as the clips above.
 */
export const CANISTER_FLY = {
	lufs: -17.2,
	peakDb: -1.3,
	/** Where in the clip it starts, and how much of the clip it plays (s). */
	from: 0.12,
	length: 0.35,
	rate: 1.35,
	fadeInS: 0.01,
	fadeOutS: 0.06,
	/** Another lifting off within this (s) shares the sound. */
	gapS: 0.15
} as const;

export const THROW_TAKES: readonly EarthCellOneShot[] = [
	'earth_canister_throw_1',
	'earth_canister_throw_2'
];

export const CRACK_TAKES: readonly EarthCellOneShot[] = [
	'earth_canister_crack_1',
	'earth_canister_crack_2'
];

export const EARTH_CELL_SOUND = {
	/**
	 * Target loudness at the ear (LUFS): clear on a phone speaker, sitting
	 * beside the Cyclone's standing hum (-20), the repair loop (-24), footsteps
	 * (-31) and street hits (-21 to -22). Never louder than the Cyclone or an
	 * Invid close by. Droplets and the pour loop were -24 and sat too loud over
	 * the Earth cues beside them (#3831): 4 dB down, still audible; every other
	 * level is as it was.
	 */
	lufs: {
		pickup: -23,
		fly: -27,
		droplets: -28,
		pour: -28,
		throw: -24,
		crack: -21
	},
	/** Pour loop playback rate from an empty tank to a full one: rising as it fills. */
	pourRate: { empty: 0.92, full: 1.24 },
	/** Seconds the pour loop fades in, fades out, and glides its pitch over. */
	pourFadeInS: 0.025,
	pourFadeOutS: 0.08,
	pourGlideS: 0.05,
	/**
	 * Seconds a droplet stream holds before another play can start: a run of
	 * droplets reaching the pilot shares the one rising sound instead of
	 * clicking or stacking on each bead.
	 */
	dropletGapS: 0.45,
	/** Short fade-out when a new droplet stream overlaps the tail of the last. */
	dropletCutS: 0.04,
	/** Spatial falloff (m) for a thrown canister cracking open where it lands. */
	crack: { near: 10, far: 140 }
} as const;

/** Linear gain that lands `clip` at `targetLufs` on Web Audio's stereo output. */
export function earthCellGain(clip: EarthCellClip, targetLufs: number): number {
	return 10 ** ((targetLufs - EARTH_CELL_CLIPS[clip].lufs) / 20);
}

/**
 * Picks a take from `takes` without ever repeating `last` back to back when
 * `takes.length > 1`. Uses `pick` (sim step count) deterministically.
 */
export function nextTake<T>(
	takes: readonly T[],
	last: number,
	pick: number
): { readonly clip: T; readonly index: number } {
	const n = takes.length;
	const mod = (k: number, m: number) => ((k % m) + m) % m;
	if (n <= 1) return { clip: takes[0]!, index: 0 };
	if (last < 0 || last >= n) {
		const index = mod(pick, n);
		return { clip: takes[index]!, index };
	}
	const step = n === 2 ? 1 : 1 + mod(pick, n - 1);
	const index = (last + step) % n;
	return { clip: takes[index]!, index };
}

/** Last played take index per multi-take group (-1 before first play). */
export interface EarthCellTurns {
	readonly throwTake: number;
	readonly crackTake: number;
}

export const EARTH_CELL_TURNS_IDLE: EarthCellTurns = { throwTake: -1, crackTake: -1 };

/** Whether a sound asked for at `nowS` is due, `gapS` after the last. */
function gapDue(lastAtS: number | null, nowS: number, gapS: number): boolean {
	if (lastAtS === null || nowS < lastAtS) return true;
	return nowS - lastAtS >= gapS - 1e-9;
}

/** Whether a droplet arriving at `nowS` should start a fresh rising sound. */
export const dropletStreamDue = (lastAtS: number | null, nowS: number): boolean =>
	gapDue(lastAtS, nowS, EARTH_CELL_SOUND.dropletGapS);

/** Whether a canister lifting off at `nowS` should start its own whip of air. */
export const canisterFlyDue = (lastAtS: number | null, nowS: number): boolean =>
	gapDue(lastAtS, nowS, CANISTER_FLY.gapS);

/** Linear gain of the whoosh for a canister lifting off. */
export const canisterFlyGain = (): number =>
	10 ** ((EARTH_CELL_SOUND.lufs.fly - CANISTER_FLY.lufs) / 20);

/** 0..1: distance share of a canister cracking `d` metres away. */
export function crackFalloff(d: number): number {
	const { near, far } = EARTH_CELL_SOUND.crack;
	if (!(d >= 0) || d >= far) return 0;
	return (Math.min(1, near / Math.max(d, near)) * (far - d)) / (far - Math.min(d, near));
}

/** Distance share and stereo pan (-1..1) of a canister cracking at `at`. */
export function crackVoice(
	at: Vec3,
	ear: Ear | null
): { readonly share: number; readonly pan: number } {
	if (!ear) return { share: 1, pan: 0 };
	const d = Math.hypot(at.x - ear.eye.x, at.y - ear.eye.y, at.z - ear.eye.z);
	const share = crackFalloff(d);
	if (share <= 0) return { share: 0, pan: 0 };
	const pan = alarmVoice(at, ear).pan * Math.min(1, d / EARTH_CELL_SOUND.crack.near);
	return { share, pan };
}

/** Gain and pitch for the continuous pouring loop, or null when not pouring. */
export interface PourVoice {
	readonly gain: number;
	readonly rate: number;
}

export function pourVoice(pouring: boolean, fillFraction: number): PourVoice | null {
	if (!pouring) return null;
	const f = clamp(Number.isFinite(fillFraction) ? fillFraction : 0, 0, 1);
	const { empty, full } = EARTH_CELL_SOUND.pourRate;
	return {
		gain: earthCellGain('earth_pour_loop', EARTH_CELL_SOUND.lufs.pour),
		rate: empty + (full - empty) * f
	};
}

/** One non-spatial one-shot cue to play. */
export interface EarthCellCue {
	readonly clip: EarthCellOneShot;
	readonly gain: number;
}

/** One spatial crack cue to play where a thrown canister landed. */
export interface EarthCrackCue extends EarthCellCue {
	readonly pan: number;
}

/** All one-shot cues for one sim step's `cells` events, and the updated take turns. */
export interface EarthCellStepCues {
	readonly pickup: EarthCellCue | null;
	readonly droplet: EarthCellCue | null;
	readonly thrown: EarthCellCue | null;
	readonly cracks: readonly EarthCrackCue[];
	readonly turns: EarthCellTurns;
}

export function earthCellStepCues(
	cells: RunStep['cells'],
	turns: EarthCellTurns,
	pick: number,
	ear: Ear | null
): EarthCellStepCues {
	if (!cells) {
		return { pickup: null, droplet: null, thrown: null, cracks: [], turns };
	}
	const L = EARTH_CELL_SOUND.lufs;
	const pickup: EarthCellCue | null =
		cells.gathered && cells.gathered.cans > 0
			? {
					clip: 'earth_canister_pickup',
					gain: earthCellGain('earth_canister_pickup', L.pickup)
				}
			: null;
	const droplet: EarthCellCue | null =
		cells.gathered && cells.gathered.beads > 0
			? {
					clip: 'earth_droplets',
					gain: earthCellGain('earth_droplets', L.droplets)
				}
			: null;
	let throwTake = turns.throwTake;
	let thrown: EarthCellCue | null = null;
	if (cells.thrown) {
		const next = nextTake(THROW_TAKES, throwTake, pick);
		throwTake = next.index;
		thrown = { clip: next.clip, gain: earthCellGain(next.clip, L.throw) };
	}
	let crackTake = turns.crackTake;
	const cracks: EarthCrackCue[] = [];
	for (const [offset, at] of (cells.cracked ?? []).entries()) {
		const voice = crackVoice(at, ear);
		if (voice.share <= 0) continue;
		const next = nextTake(CRACK_TAKES, crackTake, pick + offset);
		crackTake = next.index;
		cracks.push({
			clip: next.clip,
			gain: earthCellGain(next.clip, L.crack) * voice.share,
			pan: voice.pan
		});
	}
	const nextTurns =
		throwTake === turns.throwTake && crackTake === turns.crackTake
			? turns
			: { throwTake, crackTake };
	return { pickup, droplet, thrown, cracks, turns: nextTurns };
}
