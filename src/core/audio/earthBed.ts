/**
 * The Earth biome's background sound (#3689, #3368 A): David's
 * `earth_ambiance_loop`, playing under everything else across the town, the
 * ruins and the sand, in place of Macross City's street hum. Engine-free:
 * the shipped loop's measurement, the target loudness, the storm duck and
 * the fade timings. `src/ui/earthBedAudio` plays it on the engine's outside
 * bus, so Sound mute, hidden-tab suspend, MIA hush, world cover and indoor
 * muffling (#719) all cover it.
 *
 * Render only reads; no rules change.
 *
 * Taste call (taste:audio): the sound is David's; how loud it sits and how
 * gently it yields to the sandstorm wind (#3464) are guesses, not yet heard
 * by him.
 */

/**
 * The loop as shipped (wide stereo, 12.992 s inside 0.1 s guards), measured
 * with ffmpeg's ebur128 on the Ogg. The master peaks at -26.1 dBFS, so it is
 * encoded at unity (no headroom cut).
 */
export const EARTH_BED_CLIP = { name: 'earth_ambiance_loop', lufs: -39.6 } as const;

export const EARTH_BED = {
	/**
	 * Loudness in town, the ruins and the open sand (LUFS): matches Macross
	 * City's street bed (-38 LUFS), well under Invid footsteps (-28 LUFS near
	 * for the softest, #3746), pilot footsteps (-30..-36 LUFS), fires (-22 LUFS) and the
	 * Cyclone's hum (-20 LUFS).
	 */
	lufs: -38,
	/**
	 * Share of the level kept in the thick of the sandstorm (stormWind = 1):
	 * -6 dB (about -44 LUFS), so the two stereo loops never fight for air while
	 * the storm wind climbs to -21 LUFS (#3464).
	 */
	stormDuck: 0.5,
	/** Seconds to fade in on arrival or resume. */
	fadeInS: 2,
	/** Seconds to fade out on pause, run end, or leaving Earth. */
	fadeOutS: 0.4,
	/** Seconds to follow changes in the sandstorm wind. */
	glideS: 0.5
} as const;

const FULL_GAIN = 10 ** ((EARTH_BED.lufs - EARTH_BED_CLIP.lufs) / 20);

/**
 * Linear gain on the shipped loop: 0 when inactive (paused, ended, or off
 * Earth), otherwise `FULL_GAIN` gently ducked as `stormWind` (0..1) climbs.
 */
export function earthBedGain(active: boolean, stormWind = 0): number {
	if (!active) return 0;
	const wind = Math.min(1, Math.max(0, Number.isFinite(stormWind) ? stormWind : 0));
	return FULL_GAIN * (1 - (1 - EARTH_BED.stormDuck) * wind);
}
