/**
 * The Cyclone changing into armour and back on Earth (#3447): David's own
 * recordings in place of the sped-up Veritech transform (#3298). Engine-free:
 * the clips' measurements, the target loudness and which clip plays each way.
 * src/ui/armourChangeAudio plays what this says on the engine's bus, so the
 * Sound mute, the hidden-tab suspend and the MIA hush cover it.
 *
 * Only `earth_armour_off` (back to the bike) ships yet: the first upload of
 * `earth_armour_on` decoded to digital silence, so changing into armour keeps
 * the Veritech transform fold until a new file lands.
 *
 * Taste call (taste:audio): the sound is David's; the level and playing it
 * whole at natural speed are guesses, not yet heard by him.
 */

export type ArmourChangeWay = 'up' | 'down';

/**
 * The shipped clip as encoded (assets/audio/sfx/earth_armour_off.ogg, mono,
 * auto-trimmed from 0.025 s of David's 1.718 s master), measured with ffmpeg's
 * ebur128: integrated loudness, true peak and length.
 */
export const ARMOUR_CHANGE_CLIPS = {
	earth_armour_off: { lufs: -21.8, peakDb: -7.9, seconds: 1.693 }
} as const;

export type ArmourChangeClip = keyof typeof ARMOUR_CHANGE_CLIPS;
export const ARMOUR_CHANGE_CLIP_NAMES = Object.keys(ARMOUR_CHANGE_CLIPS) as ArmourChangeClip[];

export const ARMOUR_CHANGE_SOUND = {
	/**
	 * Loudness at the ear (LUFS): matches the Veritech transform it replaces
	 * (core/audio/film FILM_USES.transform, -22 LUFS). Because the file is mono
	 * and Web Audio upmixes mono to both speakers at unity, it sits beside the
	 * Cyclone's standing hum (-20 LUFS) and reads clearly on a phone speaker.
	 */
	lufs: -22,
	/** Short fades at both ends: `earth_armour_off` ends hard, so a ramp prevents clicks. */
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

/**
 * Which clip plays when the Cyclone's parts set off `way`, or null to fall back
 * to the Veritech transform fold (`up` until a non-silent `earth_armour_on` lands).
 */
export function armourChangeCue(way: ArmourChangeWay): ArmourChangeCue | null {
	if (way !== 'down') return null;
	return { clip: 'earth_armour_off', gain: armourChangeGain('earth_armour_off') };
}
