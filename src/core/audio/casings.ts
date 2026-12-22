/**
 * The GU-11's 55 mm brass clattering on the floor (#2226, #2310).
 *
 * Each spent casing (core/gun/casings) is heard where and when it first
 * strikes the floor: one of David's two brass recordings (`shells_1`,
 * `shells_2`, #2327), never the same one twice running, its pitch wandering a
 * little each time. Each recording is a whole clatter (the first hit, then the
 * bounces and the roll), so a casing's later bounces in the sim play nothing
 * of their own. Level follows how hard it hit; on grass it is quieter and
 * muffled (`groundSurface`); silent when the pod is high in the air.
 * Engine-free; src/ui/casingsAudio plays it on the engine's bus.
 *
 * Taste call (taste:audio): the sounds are David's; the level, falloff,
 * jitter and voice caps are guesses, cheap to change.
 */
import type { CasingStrike } from '../gun/casings';

export type CasingSurface = 'concrete' | 'grass';

/**
 * The files as supplied (assets/audio/sfx/<name>.wav; 48 kHz stereo, 3 s),
 * measured with ffmpeg's ebur128 over the whole file: integrated loudness.
 * Encoded whole (no gain), the silence trimmed: shells_1 1.87 s, shells_2
 * 2.01 s; true peaks -5.4 and -11.9 dBFS.
 */
export const SHELL_CLIPS = {
	shells_1: { lufs: -27.9, seconds: 1.87 },
	shells_2: { lufs: -36.1, seconds: 2.01 }
} as const;
export type ShellClip = keyof typeof SHELL_CLIPS;
export const SHELL_CLIP_NAMES = Object.keys(SHELL_CLIPS) as ShellClip[];

export const CASINGS = {
	/** Metres from the pod down to the floor: silent at or above this height. */
	maxHeightM: 25,
	/**
	 * Clatters at once (each about 2 s): 4 on low power, 10 on desktop. At
	 * 1,200 rounds a minute most casings land inside a ringing clatter, so the
	 * rest are dropped rather than stacking up.
	 */
	voices: { lowPower: 4, desktop: 10 },
	/**
	 * A hard strike right under the pod, in LUFS of its file at the ear: half
	 * as loud as before (#2492), perceived loudness, 10 dB down from -28, so
	 * under the pilot's own footsteps (-31, core/audio/steps) and the
	 * Battloid's footfall (-21), still audible beside the gun.
	 */
	lufs: -38,
	/** Gain scale on grass relative to concrete/asphalt. */
	grassGain: 0.42,
	/** Lowpass cutoff (Hz) on grass: brass landing in turf rings duller. */
	grassLowpassHz: 2400,
	/** A strike this hard (m/s) plays at full level; softer ones scale down. */
	fullSpeed: 7,
	/** Each play's pitch wanders this much either way. */
	jitter: 0.06
} as const;

/** One clatter to play: which file, how loud, how fast, muffled or not. */
export interface CasingPlay {
	readonly clip: ShellClip;
	readonly gain: number;
	readonly rate: number;
	/** Lowpass cutoff in Hz, or null for none. */
	readonly lowpassHz: number | null;
}

/** The clip played last, as an index into SHELL_CLIP_NAMES (-1 for none yet). */
export type CasingSoundState = number;
export const CASINGS_IDLE: CasingSoundState = -1;

/**
 * `?gunbrass=off` (or 0, false): `view`. Kill switch for the GU-11's ejected
 * brass, seen and heard, in Guardian/Battloid (#2226); on by default since
 * David kept it (#2310).
 */
export function pickGunBrass(search: string): boolean {
	const raw = new URLSearchParams(search).get('gunbrass')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/**
 * The clatter for one casing's strike on `surface`, `heightM` below the pod:
 * `play` is null for a bounce (the recording has its own) or when it is too
 * far down to hear. `random` is 0..1.
 */
export function casingClink(
	state: CasingSoundState,
	strike: CasingStrike,
	surface: CasingSurface,
	heightM: number,
	random: () => number
): { state: CasingSoundState; play: CasingPlay | null } {
	if (!strike.first) return { state, play: null };
	if (!Number.isFinite(heightM) || heightM < 0 || heightM >= CASINGS.maxHeightM)
		return { state, play: null };
	const n = SHELL_CLIP_NAMES.length;
	let turn = Math.min(n - 1, Math.floor(random() * n));
	if (n > 1 && turn === state) turn = (turn + 1 + Math.floor(random() * (n - 1))) % n;
	const clip = SHELL_CLIP_NAMES[turn]!;
	const grass = surface === 'grass';
	const hard = Math.min(1, strike.speed / CASINGS.fullSpeed);
	const level = 10 ** ((CASINGS.lufs - SHELL_CLIPS[clip].lufs) / 20);
	const heightFactor = 1 - (heightM / CASINGS.maxHeightM) * 0.55;
	const gain = level * heightFactor * (grass ? CASINGS.grassGain : 1) * (0.35 + 0.65 * hard);
	return {
		state: turn,
		play: {
			clip,
			gain,
			rate: 1 + (random() * 2 - 1) * CASINGS.jitter,
			lowpassHz: grass ? CASINGS.grassLowpassHz : null
		}
	};
}
