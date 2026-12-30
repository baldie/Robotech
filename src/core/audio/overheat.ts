/**
 * Gun overheat sounds (#799, #3451): when a gun's charge (core/meters) runs
 * fully out it sounds David's overheat clip once and locks until the charge is
 * full again — `gun_barrel_overheat.wav` on the Veritech gun pod, and
 * `earth_gun_overheat.wav` on Earth's hand blaster, saddle gun and Cyclone
 * armour gun; every trigger press while it is locked sounds his
 * `trigger_pulled_but_not_cooled.wav` once and fires nothing. The rule is
 * core/meters (`stepGunLock`); this is only the sounds' levels. Played by
 * src/ui/shieldAudio on its own bus, so the Sound mute and the MIA hush cover
 * them. `?overheat=old` restores the gun pod as it was: no lock, no sounds.
 *
 * Taste call (taste:audio): the sounds are David's; the levels are guesses,
 * cheap to change.
 */

/**
 * The files as supplied (assets/audio/sfx/<name>.wav; 48 kHz stereo), measured
 * with ffmpeg's ebur128: integrated loudness, true peak, length. The overheat
 * master was replaced on 2026-12-12 (#1092), about 10 dB hotter than the
 * first; these stats keep it at the same level in the game.
 */
export const OVERHEAT_CLIPS = {
	gun_barrel_overheat: { lufs: -6, peakDb: 0.6, seconds: 2 },
	trigger_pulled_but_not_cooled: { lufs: -18.9, peakDb: -0.6, seconds: 0.4865 },
	/** Earth's hand blaster, saddle gun and Cyclone armour gun (#3451): David's own hiss. */
	earth_gun_overheat: { lufs: -17.9, peakDb: -0.8, seconds: 0.6065 }
} as const;

export type OverheatClip = keyof typeof OVERHEAT_CLIPS;
export const OVERHEAT_CLIP_NAMES = Object.keys(OVERHEAT_CLIPS) as OverheatClip[];

/** dB taken off before encoding, against codec overshoot: the game gives it back. */
export const OVERHEAT_HEADROOM_DB = 3;

/**
 * Where each lands at the ear, in LUFS of the file. The overheat is the
 * event: level with the repair (-24 is the hands; this is the weapon), under
 * the gun's own fire. The dry click is a small mechanical tick: well under it.
 */
export const OVERHEAT_LUFS: Readonly<Record<OverheatClip, number>> = {
	gun_barrel_overheat: -20,
	trigger_pulled_but_not_cooled: -24,
	earth_gun_overheat: -20
};

/** The linear gain that lands `clip`, as decoded from the encoded file, at OVERHEAT_LUFS. */
export function overheatGain(clip: OverheatClip): number {
	const { lufs } = OVERHEAT_CLIPS[clip];
	return 10 ** ((OVERHEAT_LUFS[clip] - lufs + OVERHEAT_HEADROOM_DB) / 20);
}
