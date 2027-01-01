/**
 * The cloth coming off a jet in the Earth town's hangar (#4493): David's own
 * recording, once, as the cloth starts to move. For the Alpha Fighter now, and the
 * Beta once it can be uncovered (#4372): both use the one clip. Engine-free: the
 * clip's measurements and its level; how far it carries is a car alarm's law
 * (./carAlarm `alarmVoice`). src/ui/alphaHangarAudio plays what this says.
 *
 * Taste call (taste:audio): the sound is David's; the level is a guess, not yet
 * heard by him.
 */

/** dB applied before encoding, for headroom against Vorbis/AAC overshoot. */
export const JET_CLOTH_HEADROOM_DB = 3;

/**
 * What ships of David's 3.080 s master (s): from just before the cloth moves to past
 * its last rustle, at 2.67 s, which the automatic trim cuts.
 */
export const JET_CLOTH_TRIM = { from: 0.215, to: 2.8, fadeInS: 0.005, fadeOutS: 0.06 } as const;

/** `cloth_unfurl` as encoded (48 kHz stereo), by ffmpeg's ebur128: integrated loudness, the worse codec's true peak, and length. */
export const JET_CLOTH_CLIP = { lufs: -26.6, peakDb: -4.9, seconds: 2.585 } as const;

/** Loudness beside the jet (integrated LUFS): under the Cyclone's standing hum (-20), its first snap about as loud. */
export const JET_CLOTH_LUFS = -24;

/** Linear gain for the clip beside the jet. */
export const jetClothGain = (): number => 10 ** ((JET_CLOTH_LUFS - JET_CLOTH_CLIP.lufs) / 20);
