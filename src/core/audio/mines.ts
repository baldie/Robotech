/**
 * Proximity mines on Earth, heard (#3458): David's own recordings for planting
 * (`earth_mine_plant`) and arming (`earth_mine_arm`), replacing silence at both
 * moments. He made no file for picking one up and said to use the city's sounds
 * (#3480 A), so that is his `boombox_disc_insert`, slowed. Engine-free: the
 * clips' measurements, target levels, distance fall-off and stereo pan from the
 * ear. src/ui/mineAudio plays what this says on the engine's bus, so the Sound mute, hidden-tab suspend and
 * MIA hush cover them.
 *
 * Taste call (taste:audio): the sounds are David's; which one stands in for the
 * pickup, the levels, fall-off and panning are guesses, not yet heard by him.
 */
import type { Vec3 } from '../math';
import type { RunStep } from '../run';
import { alarmVoice } from './carAlarm';
import type { Ear } from './intruder';

/**
 * The shipped clips as encoded (assets/audio/sfx/earth_mine_*.ogg, 48 kHz
 * stereo), measured with ffmpeg's ebur128: integrated loudness, true peak and
 * length. `earth_mine_plant` is auto-trimmed from 0.030-0.495 s of David's
 * 1.480 s master (a brief ~100 ms dull thunk followed by decay, so its 400 ms
 * integrated LUFS sits well below its peak); `earth_mine_arm` ships whole
 * (0.486 s, peaking -6.9 dBFS Ogg / -3.09 dBFS AAC).
 */
export const MINE_CLIPS = {
	earth_mine_plant: { lufs: -33.8, peakDb: -9.9, seconds: 0.465 },
	earth_mine_arm: { lufs: -11.4, peakDb: -6.9, seconds: 0.486 }
} as const;

export type MineClip = keyof typeof MINE_CLIPS;
export const MINE_CLIP_NAMES = Object.keys(MINE_CLIPS) as MineClip[];

/**
 * Taking a mine, from the truck or the ground: David's disc going into the
 * boombox (Macross City's), a metal disc meeting something twice, 0.04 s and
 * 0.22 s in. Slowed so it is heavier, and cut before its tail: 0.425 s heard.
 */
export const MINE_PICKUP = {
	clip: 'boombox_disc_insert',
	rate: 0.8,
	/** How much of the clip is played (s of the clip). */
	take: 0.34,
	/** That stretch, slowed, as shipped (both codecs, ffmpeg's ebur128): loudness and true peak. */
	measured: -17.4,
	peakDb: -1.8,
	/** Where it lands (LUFS): just under the arming click, over the plant's thunk. */
	lufs: -24
} as const;

/** Every clip the mines play: their own two, and the city's one. */
export type MinePlayClip = MineClip | typeof MINE_PICKUP.clip;

export const MINE_SOUND = {
	/**
	 * Planting loudness at the ear (integrated LUFS): +4.8 dB over the shipped
	 * clip, landing its brief ~100 ms thunk around -23 LUFS active (true peak
	 * -5.1 dBFS, safe headroom on both codecs) so it reads clearly over footsteps
	 * (-31 concrete, -36 grass) and on a phone speaker.
	 */
	plantLufs: -29,
	/**
	 * Arming click loudness right beside the mine (LUFS): matches the suit
	 * button (-22), fire beside the ear (-22) and Cyclone armour-off (-22),
	 * crisp beside the Cyclone's standing hum (-20) and clear on a phone speaker.
	 */
	armLufs: -22,
	/** Full arming click within this distance (m): stepping back still hears it full. */
	near: 6,
	/** Silent at or beyond this distance (m): never carries across town. */
	far: 50,
	/** Short fades at both ends: `earth_mine_arm` begins and ends hard, so ramps prevent clicks. */
	fadeInS: 0.005,
	fadeOutS: 0.025
} as const;

/** One mine sound to play: which clip, linear gain and stereo pan (-1..1). */
export interface MinePlay {
	readonly clip: MinePlayClip;
	readonly gain: number;
	readonly pan: number;
	/** Playback speed, and how much of the clip is played (s of the clip). Absent: as it is, whole. */
	readonly rate?: number;
	readonly take?: number;
}

/** Linear gain that lands `clip` at its target loudness. */
export function mineGain(clip: MineClip): number {
	const target = clip === 'earth_mine_plant' ? MINE_SOUND.plantLufs : MINE_SOUND.armLufs;
	return 10 ** ((target - MINE_CLIPS[clip].lufs) / 20);
}

/** 0..1: the arming click's level `d` metres from the mine. */
export function mineArmFalloff(d: number, t = MINE_SOUND): number {
	if (!(d >= 0) || d >= t.far) return 0;
	const law = d <= t.near ? 1 : t.near / d;
	const k = Math.max(0, (d - t.far / 2) / (t.far / 2));
	return law * (1 - k * k * (3 - 2 * k));
}

/** Taking a mine: in the pilot's hands, centred at full level. */
export function minePickupCue(): MinePlay {
	const { clip, rate, take, measured, lufs } = MINE_PICKUP;
	return { clip, gain: 10 ** ((lufs - measured) / 20), pan: 0, rate, take };
}

/** Planting a mine: right at the pilot's hands, centred at full level. */
export function minePlantCue(): MinePlay {
	return { clip: 'earth_mine_plant', gain: mineGain('earth_mine_plant'), pan: 0 };
}

/**
 * A mine arming at `at`, heard from `ear`: null when out of earshot or without
 * an ear. Centred right beside it, panning to its side as the pilot steps back.
 */
export function mineArmVoice(at: Vec3, ear: Ear | null, t = MINE_SOUND): MinePlay | null {
	if (!ear) return null;
	const d = Math.hypot(at.x - ear.eye.x, at.y - ear.eye.y, at.z - ear.eye.z);
	const falloff = mineArmFalloff(d, t);
	if (falloff <= 0) return null;
	return {
		clip: 'earth_mine_arm',
		gain: mineGain('earth_mine_arm') * falloff,
		pan: alarmVoice(at, ear).pan * Math.min(1, d / t.near)
	};
}

/** Every mine sound this step's `mines` and `hand` events ask for, heard from `ear`. */
export function mineStepCues(
	{ mines, hand }: Pick<RunStep, 'mines' | 'hand'>,
	ear: Ear | null
): MinePlay[] {
	const out: MinePlay[] = [];
	if (hand?.picked === 'mine') out.push(minePickupCue());
	if (mines?.planted) out.push(minePlantCue());
	for (const at of mines?.armed ?? []) {
		const voice = mineArmVoice(at, ear);
		if (voice) out.push(voice);
	}
	return out;
}
