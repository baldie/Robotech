/**
 * The suit's radar button (#1158): each press sounds David's
 * `suit_button.wav` once (David, 2026-12-12: "use the downloads\suit_button.wav
 * as the sound effect"). The rule is core/onfoot/suitRadar (the press edge,
 * in the step); this is only the sound's level. Played by src/ui/shieldAudio
 * on its own bus, beside the radar's blip, so the Sound mute and the MIA hush
 * cover it.
 *
 * Taste call (taste:audio): the sound is David's; the level is a guess, cheap
 * to change.
 */

/**
 * The file as supplied (assets/audio/sfx/suit_button.wav; 48 kHz stereo),
 * measured with ffmpeg's ebur128: integrated loudness, true peak, length.
 */
export const SUIT_BUTTON_CLIP = {
	name: 'suit_button',
	lufs: -23.4,
	peakDb: -2.7,
	seconds: 1
} as const;

/** dB taken off before encoding, against codec overshoot (true peak -2.7): the game gives it back. */
export const SUIT_BUTTON_HEADROOM_DB = 3;

/**
 * Where it lands at the ear, in LUFS of the file: a small press of the
 * player's own, a little over the empty-weapon ticks (#799, #989, -24), well
 * under the engine and the fire.
 */
export const SUIT_BUTTON_LUFS = -22;

/** The linear gain that lands the encoded file at SUIT_BUTTON_LUFS. */
export function suitButtonGain(): number {
	return 10 ** ((SUIT_BUTTON_LUFS - SUIT_BUTTON_CLIP.lufs + SUIT_BUTTON_HEADROOM_DB) / 20);
}
