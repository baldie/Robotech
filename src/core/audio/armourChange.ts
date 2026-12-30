/**
 * The Cyclone changing into armour and back on Earth (#3447): David's own
 * recordings in place of the sped-up Veritech transform (#3298). Engine-free:
 * the clips' measurements, the target loudness and which clip plays each way.
 * src/ui/armourChangeAudio plays what this says on the engine's bus, so the
 * Sound mute, the hidden-tab suspend and the MIA hush cover it.
 *
 * `earth_armour_on` plays as the parts lock on, `earth_armour_off` as they fold
 * back into the bike. The Veritech transform fold is only the stand-in while
 * the files load.
 *
 * Taste call (taste:audio): the sound is David's; the level and playing it
 * whole at natural speed are guesses, not yet heard by him.
 */

export type ArmourChangeWay = 'up' | 'down';

/** dB taken off before encoding so neither Vorbis nor AAC overshoots full scale. */
export const ARMOUR_CHANGE_HEADROOM_DB = 5;

/**
 * The shipped clips as encoded (assets/audio/sfx/earth_armour_*.ogg, silence
 * trimmed, ARMOUR_CHANGE_HEADROOM_DB down), measured with ffmpeg's ebur128:
 * integrated loudness as heard from both speakers, true peak and length.
 * `earth_armour_on` ships mono (-14.9 LUFS), which Web Audio copies to both
 * speakers at unity, so its loudness here is 3 LU over the file's own;
 * `earth_armour_off` ships stereo.
 */
export const ARMOUR_CHANGE_CLIPS = {
	earth_armour_on: { lufs: -11.9, peakDb: -4.2, seconds: 1.22 },
	earth_armour_off: { lufs: -11.5, peakDb: -3.6, seconds: 1.096 }
} as const;

export type ArmourChangeClip = keyof typeof ARMOUR_CHANGE_CLIPS;
export const ARMOUR_CHANGE_CLIP_NAMES = Object.keys(ARMOUR_CHANGE_CLIPS) as ArmourChangeClip[];

export const ARMOUR_CHANGE_SOUND = {
	/**
	 * Loudness at the ear (LUFS): matches the Veritech transform it replaces
	 * (core/audio/film FILM_USES.transform), beside the Cyclone's standing hum.
	 */
	lufs: -22,
	/** Short fades at both ends: `earth_armour_off` ends hard, so ramps prevent clicks. */
	fadeInS: 0.005,
	fadeOutS: 0.04
} as const;

export interface ArmourChangeCue {
	readonly clip: ArmourChangeClip;
	readonly gain: number;
}

/** Linear gain that lands `clip` at ARMOUR_CHANGE_SOUND.lufs. */
export function armourChangeGain(clip: ArmourChangeClip): number {
	return 10 ** ((ARMOUR_CHANGE_SOUND.lufs - ARMOUR_CHANGE_CLIPS[clip].lufs) / 20);
}

/** Which clip plays, and how loud, when the Cyclone's parts set off `way`. */
export function armourChangeCue(way: ArmourChangeWay): ArmourChangeCue {
	const clip = way === 'up' ? 'earth_armour_on' : 'earth_armour_off';
	return { clip, gain: armourChangeGain(clip) };
}
