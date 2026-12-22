/**
 * The machine's damage warning (#1269): David's `veritech_damage_warning.wav`
 * replaced the synthesised two-beep placeholder (#227, #235). David
 * (2026-12-13): "replace current damage sound with
 * downloads\veritech_damage_warning.wav but only play it once - not repeated".
 * When it sounds is core/death/alarm (once per burst, ALARM.quietMs); this is
 * only the sound's level. Played whole, once, by src/ui/shieldAudio warn on its
 * own bus, so the Sound mute and the MIA hush cover it.
 *
 * Taste call (taste:audio): the sound is David's; the level is a guess, cheap
 * to change.
 */

/**
 * The file as supplied (assets/audio/sfx/veritech_damage_warning.wav; 48 kHz
 * stereo), measured with ffmpeg's ebur128: integrated loudness, true peak,
 * length. Six one-second pulses with no silence at either end, so the trim
 * leaves it whole.
 */
export const DAMAGE_WARNING_CLIP = {
	name: 'veritech_damage_warning',
	lufs: -4.4,
	peakDb: 0.2,
	seconds: 6
} as const;

/**
 * dB taken off before encoding, against codec overshoot: at full level the
 * Vorbis decoded to +1.1 dBFS and the AAC to +0.3. The game gives it back.
 */
export const DAMAGE_WARNING_HEADROOM_DB = 3;

/**
 * Where it lands at the ear, in LUFS of the file: level with the gun's
 * overheat (#799, -20), the other alarm the machine raises, over the
 * empty-weapon ticks (-24) and under the fire. The file is very hot (-4.4), so
 * this is about 15 dB down.
 */
export const DAMAGE_WARNING_LUFS = -20;

/** The linear gain that lands the encoded file at DAMAGE_WARNING_LUFS. */
export function damageWarningGain(): number {
	return 10 ** ((DAMAGE_WARNING_LUFS - DAMAGE_WARNING_CLIP.lufs + DAMAGE_WARNING_HEADROOM_DB) / 20);
}
