/**
 * The wind of the sandstorm at the edge of the Earth town's world (#3464,
 * #2899): David's `earth_storm_loop`, rising from silence in town as
 * `core/earth/storm` `stormWind` climbs toward the dust. Engine-free: the
 * shipped loop's measurement, the target loudness and the gain curve.
 * `src/ui/windAudio` plays it on the engine's outside bus, so Sound mute,
 * hidden-tab suspend, MIA's hush and indoor muffling (#719) all cover it.
 *
 * It reads `stormWind` and changes no rules.
 *
 * Taste call (taste:audio): the sound is David's; the level and how it sits
 * over the town's background loop (#3368) are guesses, not yet heard by him.
 */

/** Decibels the loop is encoded down: the master peaks over full scale (+0.1 dBFS). */
export const WIND_HEADROOM_DB = 6;

/** The loop as shipped (stereo, WIND_HEADROOM_DB down), measured with ffmpeg's ebur128 on the Ogg. */
export const WIND_CLIP = { name: 'earth_storm_loop', lufs: -17.5 } as const;

export const WIND = {
	/**
	 * Loudness in the thick of the storm (LUFS): just under the Cyclone's
	 * standing hum (-20) and beside a fire (-22), rising over the town bed
	 * as you ride out.
	 */
	lufs: -21,
	/** Seconds the level takes to follow where you are. */
	glideS: 0.5
} as const;

const FULL_GAIN = 10 ** ((WIND.lufs - WIND_CLIP.lufs) / 20);

/** Linear gain on the shipped loop for `wind` (0..1 from `stormWind`). */
export function windGain(wind: number): number {
	if (!(wind > 0)) return 0;
	return FULL_GAIN * Math.min(1, wind);
}
