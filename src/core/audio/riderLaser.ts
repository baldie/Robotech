/**
 * The rider's gun shot on Earth (#3708, verdict A on #3369): David's own
 * `rider_laser.wav` in place of the synthesised stand-in chirp (#2896) for all
 * three Earth guns — the hand blaster on foot, the Cyclone's saddle gun, and
 * the gun in Cyclone armour. Macross City and space keep their sounds.
 *
 * Engine-free: the shipped clip's measurements, codec headroom, target mix
 * level, voice limit and tail-fade timings. `src/ui/riderLaserAudio.ts` plays
 * what this says on the engine's unmuffled bus (`bus.out`), so Sound mute,
 * hidden-tab suspend, MIA hush and world cover all apply while shooting inside
 * a house is never muffled.
 *
 * Taste call (taste:audio): the sound is David's; the mix level, voice limit
 * and tail fade are guesses, not yet heard by him.
 */

/** A mono file copied at unity to both L and R in Web Audio measures +3.01 dB louder in stereo. */
export const RIDER_LASER_MONO_UPMIX_DB = 10 * Math.log10(2);

/** dB taken off before encoding, against codec overshoot: Vorbis peaked +1.88 dBFS and AAC +0.32 dBFS at 0 dB. */
export const RIDER_LASER_HEADROOM_DB = 3;

/**
 * The shipped clip as encoded (`assets/audio/sfx/rider_laser.ogg` and `.m4a`,
 * auto-trimmed 0.005-2.000 s of David's 2.000 s 48 kHz stereo master, folded
 * to mono by ENCODE_DEFAULT with 0.9989 L-R correlation, encoded 3 dB down for
 * headroom), measured with ffmpeg's ebur128: mono integrated loudness, worst
 * true peak across Ogg (-0.5 dBFS) and AAC (-1.9 dBFS), and trimmed length.
 */
export const RIDER_LASER_CLIP = {
	name: 'rider_laser',
	lufs: -14.8,
	peakDb: -0.5,
	seconds: 1.995,
	mono: true
} as const;

export const RIDER_LASER_SOUND = {
	/**
	 * Single-shot loudness at the ear (stereo-equivalent integrated LUFS over the
	 * 1.995 s clip). Because the blast's body is ~0.4 s followed by a ~1.6 s tail,
	 * -23 LUFS integrated lands the active 0-0.4 s punch at -19.3 LUFS (matching
	 * the Veritech gun pod at -19 and sitting over `earth_gun_overheat` at -20),
	 * 4.5 Hz tapping on foot or in the saddle at -18.4 LUFS, and a sustained 10 Hz
	 * burst in Cyclone armour at -17.0 LUFS (-17.7 LUFS above 300 Hz for a phone
	 * speaker), with true peak around -11.1 dBFS so it stays clear and even with
	 * ample headroom beside explosions and the Cyclone's hum.
	 */
	lufs: -23,
	/**
	 * Maximum simultaneous shot voices. At 10 Hz in armour, the oldest voice is
	 * already ~29 dB down under `tailFadeTauS` before it is stolen, so 3 voices
	 * keep sustained bursts seamless without piling up tails or CPU on phones.
	 */
	maxVoices: 3,
	/**
	 * Exponential decay time constant (s) started on every earlier still-sounding
	 * shot the instant a new shot fires. A single shot (or the last shot of a
	 * burst) plays its full ~2 s tail untouched; held 10 Hz fire keeps every fresh
	 * attack crisp and within ~0.6 dB RMS of the first shot.
	 */
	tailFadeTauS: 0.06,
	/** Fade-out time (s) when stealing the oldest voice past `maxVoices`, or on stop/reset. */
	stealFadeS: 0.035,
	/** Short start ramp (s): click-free while keeping the ~20 ms transient sharp. */
	fadeInS: 0.003,
	/** End fade-out (s): cleanly silences the trailing -22 dBFS blip at the end of the 2 s master. */
	fadeOutS: 0.035
} as const;

/** Stereo-equivalent integrated loudness of `rider_laser` played at unity on Web Audio's stereo bus. */
export function riderLaserStereoLufs(): number {
	return RIDER_LASER_CLIP.lufs + (RIDER_LASER_CLIP.mono ? RIDER_LASER_MONO_UPMIX_DB : 0);
}

/** Linear gain that lands a single `rider_laser` shot at `RIDER_LASER_SOUND.lufs` stereo-equivalent. */
export function riderLaserGain(targetLufs: number = RIDER_LASER_SOUND.lufs): number {
	return 10 ** ((targetLufs - riderLaserStereoLufs()) / 20);
}

/**
 * Given `activeCount` shots already sounding when a new shot fires, returns how
 * many oldest voices must be stolen so total simultaneous voices never exceed
 * `maxVoices`.
 */
export function voicesToSteal(
	activeCount: number,
	maxVoices: number = RIDER_LASER_SOUND.maxVoices
): number {
	const limit = Math.max(1, Math.floor(maxVoices));
	return Math.max(0, activeCount - (limit - 1));
}
