/**
 * Out of missiles (#989, #3470): a missile press with nothing left in the
 * Veritech's bay — or on Earth, while the Cyclone armour's next salvo loads —
 * sounds David's `empty_missiles.wav` once and fires nothing. The rule is
 * core/missile/step (`launch`, Veritech) and core/drive/armourStep
 * (`armourFires`, Cyclone armour): one press, whatever input made it; this is
 * only the sound's level. Played by src/ui/shieldAudio on its own bus, beside
 * #799's dry gun click, so the Sound mute and the MIA hush cover it.
 *
 * Taste call (taste:audio): the sound is David's; the level is a guess, cheap
 * to change.
 */

/**
 * The file as supplied (assets/audio/sfx/empty_missiles.wav; 48 kHz stereo),
 * measured with ffmpeg's ebur128: integrated loudness, true peak, length.
 */
export const EMPTY_MISSILES_CLIP = {
	name: 'empty_missiles',
	lufs: -23,
	peakDb: -0.4,
	seconds: 1
} as const;

/** dB taken off before encoding, against codec overshoot (true peak -0.4): the game gives it back. */
export const EMPTY_MISSILES_HEADROOM_DB = 3;

/**
 * Where it lands at the ear, in LUFS of the file: level with the gun's dry
 * click (#799, -24), the other empty-weapon tick, well under the fire itself.
 */
export const EMPTY_MISSILES_LUFS = -24;

/** The linear gain that lands the encoded file at EMPTY_MISSILES_LUFS. */
export function emptyMissilesGain(): number {
	return 10 ** ((EMPTY_MISSILES_LUFS - EMPTY_MISSILES_CLIP.lufs + EMPTY_MISSILES_HEADROOM_DB) / 20);
}
