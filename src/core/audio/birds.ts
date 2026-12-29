/**
 * Rooftop birds bursting up on Earth, heard (#3467): David's own recordings
 * (`earth_birds_1`, `earth_birds_2`; `earth_birds_3` not yet supplied), played
 * by turns without repeating back to back whenever a flock is startled off a
 * roof or tree. Engine-free: the clips' measurements, target level, distance
 * fall-off across the Earth town, stereo pan from the ear, and take rotation.
 * src/ui/birdAudio plays what this says on the engine's outside bus, so walls
 * muffle it indoors (#719) and Sound mute, hidden-tab suspend and MIA hush
 * cover it.
 *
 * Taste call (taste:audio): the sounds are David's; the level, distance curve,
 * panning, pitch jitter and voice cap are guesses, not yet heard by him.
 */
import type { Vec3 } from '../math';
import type { RunStep } from '../run';
import { alarmVoice } from './carAlarm';
import type { Ear } from './intruder';

/**
 * The shipped clips as encoded (assets/audio/sfx/earth_birds_*.ogg, 48 kHz
 * stereo), measured with ffmpeg's ebur128: integrated loudness, worst true peak
 * across Ogg/AAC, and trimmed length.
 * - `earth_birds_1`: auto-trimmed 0.185-2.045 s of David's 2.280 s master
 *   (1.860 s; -26.1 LUFS Ogg / -26.4 AAC; true peak -3.6 dBFS Ogg / -2.9 AAC).
 * - `earth_birds_2`: auto-trimmed 0.000-2.845 s of David's 3.000 s master
 *   (2.845 s; -36.4 LUFS Ogg / -36.1 AAC; true peak -19.5 dBFS Ogg / -20.9 AAC).
 */
export const BIRD_CLIPS = {
	earth_birds_1: { lufs: -26.1, peakDb: -2.9, seconds: 1.86 },
	earth_birds_2: { lufs: -36.4, peakDb: -19.5, seconds: 2.845 }
} as const;

export type BirdClip = keyof typeof BIRD_CLIPS;
export const BIRD_CLIP_NAMES = Object.keys(BIRD_CLIPS) as BirdClip[];

export const BIRD_SOUND = {
	/**
	 * Loudness right by a startled flock (integrated LUFS): below the Cyclone's
	 * standing hum (-20) and fire right beside the ear (-22), clear under a roof
	 * and on a phone speaker, keeping true peak below -1.5 dBFS on both codecs.
	 */
	lufs: -25,
	/** Full level within this distance (m): standing under the roof or tree hears it full. */
	near: 15,
	/** Additional metres past `near` at which level halves (-6 dB): carries two streets across town (~180 m at -12 dB). */
	halfAt: 55,
	/** Smoothly fades out from here (m)... */
	fadeFrom: 220,
	/** ...to silent at or beyond this distance (m). */
	far: 320,
	/** Maximum simultaneous startled-flock voices. */
	voices: { desktop: 3, lowPower: 2 },
	/** Slight playback-rate wander (+/-) so nearby flocks never phase or sound identical while keeping crow wings unmistakable. */
	rateJitter: 0.04,
	/** Short click-free edge fades (s). */
	fadeInS: 0.005,
	fadeOutS: 0.04
} as const;

/** One startled flock to play: which take, linear gain, stereo pan (-1..1) and playback rate. */
export interface BirdPlay {
	readonly clip: BirdClip;
	readonly gain: number;
	readonly pan: number;
	readonly rate: number;
}

/** The clip played last, as an index into BIRD_CLIP_NAMES (-1 for none yet). */
export type BirdSoundState = number;
export const BIRDS_IDLE: BirdSoundState = -1;

/** Linear gain that lands `clip` at BIRD_SOUND.lufs right by the flock. */
export function birdGain(clip: BirdClip): number {
	return 10 ** ((BIRD_SOUND.lufs - BIRD_CLIPS[clip].lufs) / 20);
}

/** 0..1: a startled flock's level `d` metres from the ear. */
export function birdFalloff(d: number, t = BIRD_SOUND): number {
	if (!(d >= 0) || d >= t.far) return 0;
	const law = d <= t.near ? 1 : t.halfAt / (t.halfAt + (d - t.near));
	if (d <= t.fadeFrom) return law;
	const k = (d - t.fadeFrom) / (t.far - t.fadeFrom);
	return law * (1 - k * k * (3 - 2 * k));
}

/**
 * Picks the next take index in `0..count-1`, never repeating `last` back to
 * back when `count > 1`. `random` is in [0, 1).
 */
export function pickBirdTake(
	last: BirdSoundState,
	random: () => number,
	count = BIRD_CLIP_NAMES.length
): number {
	if (count <= 1) return 0;
	if (last < 0 || last >= count) return Math.min(count - 1, Math.floor(random() * count));
	const raw = Math.min(count - 2, Math.floor(random() * (count - 1)));
	return raw >= last ? raw + 1 : raw;
}

const dist = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/**
 * Turns a step's `birds` event into the startled-flock sounds heard from `ear`,
 * nearest first up to `limit`, advancing `state` so consecutive takes never
 * repeat back to back.
 */
export function birdStepCues(
	state: BirdSoundState,
	birds: RunStep['birds'],
	ear: Ear | null,
	random: () => number,
	limit: number = BIRD_SOUND.voices.desktop
): { readonly state: BirdSoundState; readonly cues: readonly BirdPlay[] } {
	if (!birds?.startled.length || !ear || limit <= 0) return { state, cues: [] };
	const audible = birds.startled
		.map((at) => {
			const d = dist(at, ear.eye);
			return { at, d, falloff: birdFalloff(d) };
		})
		.filter(({ falloff }) => falloff > 0)
		.sort((a, b) => a.d - b.d)
		.slice(0, limit);
	if (!audible.length) return { state, cues: [] };
	let last = state;
	const cues: BirdPlay[] = [];
	for (const { at, d, falloff } of audible) {
		last = pickBirdTake(last, random);
		const clip = BIRD_CLIP_NAMES[last]!;
		const pan = alarmVoice(at, ear).pan * Math.min(1, d / BIRD_SOUND.near);
		const rate = 1 + (random() * 2 - 1) * BIRD_SOUND.rateJitter;
		cues.push({ clip, gain: birdGain(clip) * falloff, pan, rate });
	}
	return { state: last, cues };
}
