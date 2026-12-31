/**
 * The rider's gun shots on Earth (#3708, verdict A on #3369; upgrade levels #3469):
 * David's own recordings, stepping up to his heavier shots as upgrades are
 * bought from Lunk's truck (#3439):
 *
 * - Hand blaster level 0 -> `one_blast` (#4275), levels 1..3 -> `earth_shot_level_1..3`
 * - Cyclone saddle gun -> stays on `one_blast` (not upgraded at Lunk's truck)
 * - Cyclone armour gun level 0 -> `rider_laser`, levels 1..3 -> `earth_armour_shot_level_1..3`
 *
 * The first two fire one shot a press; the armour's gun fires in bursts, held.
 * `rider_laser` also stands in while another clip is still decoding.
 *
 * Macross City and space keep their sounds unchanged.
 *
 * Engine-free: every shipped clip's measurements, codec headroom, target mix
 * levels, voice limit and tail-fade timings. `src/ui/riderLaserAudio.ts` plays
 * what this says on the engine's unmuffled bus (`bus.out`), so Sound mute,
 * hidden-tab suspend, MIA hush and world cover all apply while shooting inside
 * a house is never muffled.
 *
 * Taste call (taste:audio): the sounds are David's; the mix levels, voice limit
 * and tail fade are guesses, not yet heard by him.
 */

/** A mono file copied at unity to both L and R in Web Audio measures +3.01 dB louder in stereo. */
export const RIDER_LASER_MONO_UPMIX_DB = 10 * Math.log10(2);

/** dB taken off `rider_laser` before encoding, against codec overshoot: Vorbis peaked +1.88 dBFS and AAC +0.32 dBFS at 0 dB. */
export const RIDER_LASER_HEADROOM_DB = 3;

/** Which Earth gun fired a shot (#3469). */
export type EarthShotWeapon = 'blaster' | 'saddle' | 'armour';

export interface RiderLaserClipMeta {
	readonly name: EarthShotClipName;
	/** Integrated loudness of the shipped OGG (LUFS, ffmpeg ebur128). */
	readonly lufs: number;
	/** Worst true peak across shipped OGG and M4A (dBFS). */
	readonly peakDb: number;
	/** Shipped OGG length (s). */
	readonly seconds: number;
	/** True when shipped mono under ENCODE_DEFAULT (subject to Web Audio +3.01 dB stereo upmix). */
	readonly mono: boolean;
	/**
	 * Target stereo-equivalent integrated loudness at the ear (LUFS).
	 * Calibrated so each clip's active 400 ms punch (ebur128 momentary max) steps
	 * gently upward from base `-19.3 LUFS` (`rider_laser` and `one_blast`) to `-19.0` (level 1),
	 * `-18.5` (level 2) and `-18.0 LUFS` (level 3) while keeping single-shot
	 * peaks at least 7.7 dB under full scale and phone-speaker (>300 Hz) punch
	 * clear above the Earth bed and Cyclone hum.
	 */
	readonly targetLufs: number;
}

/**
 * Every shipped Earth rider gun clip (`assets/audio/sfx/*.ogg` and `.m4a`),
 * measured with ffmpeg's ebur128: integrated loudness, worst true peak across
 * OGG and AAC, trimmed length, mono flag, and target stereo-equivalent mix level.
 */
export const RIDER_LASER_CLIPS = {
	rider_laser: {
		name: 'rider_laser',
		lufs: -14.8,
		peakDb: -0.5,
		seconds: 1.995,
		mono: true,
		targetLufs: -23
	},
	one_blast: {
		name: 'one_blast',
		lufs: -8.3,
		peakDb: -0.5,
		seconds: 0.613,
		mono: false,
		targetLufs: -19.6
	},
	earth_shot_level_1: {
		name: 'earth_shot_level_1',
		lufs: -14.2,
		peakDb: -1.1,
		seconds: 0.74,
		mono: false,
		targetLufs: -22.3
	},
	earth_shot_level_2: {
		name: 'earth_shot_level_2',
		lufs: -13.7,
		peakDb: -3.2,
		seconds: 0.744,
		mono: true,
		targetLufs: -19
	},
	earth_shot_level_3: {
		name: 'earth_shot_level_3',
		lufs: -13.7,
		peakDb: -0.7,
		seconds: 2.225,
		mono: false,
		targetLufs: -21.9
	},
	earth_armour_shot_level_1: {
		name: 'earth_armour_shot_level_1',
		lufs: -13.5,
		peakDb: -1.4,
		seconds: 1.56,
		mono: false,
		targetLufs: -22.2
	},
	earth_armour_shot_level_2: {
		name: 'earth_armour_shot_level_2',
		lufs: -19.9,
		peakDb: -1.1,
		seconds: 2.025,
		mono: true,
		targetLufs: -23.5
	},
	earth_armour_shot_level_3: {
		name: 'earth_armour_shot_level_3',
		lufs: -16.2,
		peakDb: -2.1,
		seconds: 1.782,
		mono: true,
		targetLufs: -21.8
	}
} as const;

export type EarthShotClipName = keyof typeof RIDER_LASER_CLIPS;

export const RIDER_LASER_CLIP_NAMES = Object.keys(
	RIDER_LASER_CLIPS
) as readonly EarthShotClipName[];

/** Hand blaster clips by upgrade level 0..3 (#3708, #3469). */
export const BLASTER_LEVEL_CLIPS = [
	'one_blast',
	'earth_shot_level_1',
	'earth_shot_level_2',
	'earth_shot_level_3'
] as const satisfies readonly EarthShotClipName[];

/** Cyclone armour gun clips by upgrade level 0..3 (#3708, #3469). */
export const ARMOUR_LEVEL_CLIPS = [
	'rider_laser',
	'earth_armour_shot_level_1',
	'earth_armour_shot_level_2',
	'earth_armour_shot_level_3'
] as const satisfies readonly EarthShotClipName[];

/** The armour gun's level 0 clip, and the stand-in while any other decodes. */
export const RIDER_LASER_CLIP = RIDER_LASER_CLIPS.rider_laser;

/** The rider's default single shot (#4275): the hand blaster at level 0, and the saddle gun. */
export const ONE_BLAST_CLIP = RIDER_LASER_CLIPS.one_blast;

export const RIDER_LASER_SOUND = {
	/**
	 * Base single-shot loudness at the ear (stereo-equivalent integrated LUFS over
	 * `rider_laser`'s 1.995 s clip). Because the blast's body is ~0.4 s followed by
	 * a ~1.6 s tail, -23 LUFS integrated lands the active 0-0.4 s punch at -19.3 LUFS
	 * (matching the Veritech gun pod at -19 and sitting over `earth_gun_overheat` at -20),
	 * and a sustained 10 Hz burst in Cyclone armour at -17.0 LUFS (-17.7 LUFS above
	 * 300 Hz for a phone speaker), with true peak around -11.1 dBFS.
	 */
	lufs: RIDER_LASER_CLIP.targetLufs,
	/**
	 * Maximum simultaneous shot voices. At 10 Hz in armour, the oldest voice is
	 * already ~29 dB down under `tailFadeTauS` before it is stolen, so 3 voices
	 * keep sustained bursts seamless without piling up tails or CPU on phones.
	 */
	maxVoices: 3,
	/**
	 * Exponential decay time constant (s) started on every earlier still-sounding
	 * shot the instant a new shot fires. A single shot (or the last shot of a
	 * burst) plays its full tail untouched; held 10 Hz fire keeps every fresh
	 * attack crisp and even.
	 */
	tailFadeTauS: 0.06,
	/** Fade-out time (s) when stealing the oldest voice past `maxVoices`, or on stop/reset. */
	stealFadeS: 0.035,
	/** Short start ramp (s): click-free (including `earth_shot_level_1`'s sample-0 attack) while keeping transients sharp. */
	fadeInS: 0.003,
	/** End fade-out (s): cleanly silences trailing edges and the -22 dBFS blip at the end of `rider_laser`. */
	fadeOutS: 0.035
} as const;

/** Which Earth shot clip plays for `weapon` at Lunk's truck upgrade `level` (0..3, #3469). */
export function riderLaserClipFor(
	weapon: EarthShotWeapon = 'blaster',
	level = 0
): EarthShotClipName {
	if (weapon === 'saddle') return ONE_BLAST_CLIP.name;
	const clamped = Math.max(0, Math.min(3, Math.floor(level)));
	return weapon === 'armour' ? ARMOUR_LEVEL_CLIPS[clamped]! : BLASTER_LEVEL_CLIPS[clamped]!;
}

/** Stereo-equivalent integrated loudness of `clip` played at unity on Web Audio's stereo bus. */
export function riderLaserStereoLufs(clip: EarthShotClipName = RIDER_LASER_CLIP.name): number {
	const meta = RIDER_LASER_CLIPS[clip];
	return meta.lufs + (meta.mono ? RIDER_LASER_MONO_UPMIX_DB : 0);
}

/** Linear gain that lands `clip` at `targetLufs` (defaults to the clip's own target) stereo-equivalent. */
export function riderLaserGain(
	targetLufs?: number,
	clip: EarthShotClipName = RIDER_LASER_CLIP.name
): number {
	const goal = targetLufs ?? RIDER_LASER_CLIPS[clip].targetLufs;
	return 10 ** ((goal - riderLaserStereoLufs(clip)) / 20);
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
