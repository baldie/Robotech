/**
 * Earth's spare garage door and Lunk's truck tailgate (#3460): David's own
 * recordings in place of Macross City's synthesised lift groan (#2228).
 * Engine-free: the clips' measurements, target loudnesses, and distance
 * falloff curves. `src/ui/earthDoorAudio.ts` plays what this says on the
 * engine's bus, so Sound mute, hidden-tab suspend and MIA hush cover it.
 *
 * - `earth_garage_door`: plays once when the spare's garage door begins
 *   rolling up across town. Carries far (700 m reach, half-gain 180 m past
 *   25 m) and pans live with the camera so a pilot on foot hears what opened
 *   and which way to run, even on a phone speaker.
 * - `earth_tailgate_down` / `earth_tailgate_up`: play when a truck's tailgate
 *   starts dropping as you pull up or pulling up as you leave, heard nearby
 *   (60 m reach).
 *
 * Taste call (taste:audio): the sounds are David's; the levels and distance
 * falloff curves are guesses, not yet heard by him.
 */

/** dB applied before encoding, for headroom against Vorbis/AAC overshoot. */
export const EARTH_DOOR_HEADROOM_DB = 4;

/**
 * The shipped clips as encoded (`assets/audio/sfx/<name>.ogg`, auto-trimmed
 * and encoded `EARTH_DOOR_HEADROOM_DB` down), measured with ffmpeg's ebur128:
 * integrated loudness (LUFS), true peak (dBFS) and length (seconds).
 *
 * - `earth_garage_door`: 48 kHz stereo (2.250 s of 3.000 s master), rolling
 *   rumble then metallic clang around 1.3-1.7 s.
 * - `earth_tailgate_down`: 48 kHz mono (0.710 s of 0.880 s master, redundant
 *   stereo folded), chain and steel flap drop (0.4 s active loudness -18.9 LUFS).
 * - `earth_tailgate_up`: 48 kHz mono (2.665 s of 3.000 s master, redundant
 *   stereo folded), latch slam (0.4 s active loudness -19.0 LUFS) plus decay tail.
 */
export const EARTH_DOOR_CLIPS = {
	earth_garage_door: { lufs: -21.3, peakDb: -5.4, seconds: 2.25 },
	earth_tailgate_down: { lufs: -21.7, peakDb: -3.1, seconds: 0.71 },
	earth_tailgate_up: { lufs: -24.0, peakDb: -5.4, seconds: 2.665 }
} as const;

export type EarthDoorClip = keyof typeof EARTH_DOOR_CLIPS;
export const EARTH_DOOR_CLIP_NAMES = Object.keys(EARTH_DOOR_CLIPS) as EarthDoorClip[];

export type TailgateKind = 'down' | 'up';

/**
 * The spare's garage door across town: near enough to -19 LUFS beside the
 * doorway (peak -3.1 dBFS, no clipping), falling gently so at 250-350 m across
 * the Earth town it still lands around -26 to -28 LUFS and reads on a phone
 * speaker.
 */
export const GARAGE_DOOR_SOUND = {
	lufs: -19,
	/** Full level within this distance of the doorway (m). */
	near: 25,
	/** Past `near`, distance (m) at which gain halves: slow enough to carry across town. */
	halfAt: 180,
	/** Smooth linear taper to silence from `fadeFrom` to `far` (m). */
	fadeFrom: 550,
	far: 700,
	fadeInS: 0.005,
	fadeOutS: 0.04
} as const;

/**
 * Lunk's truck tailgate: heard over the Cyclone's -20 LUFS standing hum right
 * behind the truck (`down` active slam ~-18.2 LUFS; `up` active slam ~-19.0
 * LUFS, a touch softer than the drop, its integrated LUFS pulled lower by the
 * long settling tail) and fading out down the block by 60 m.
 */
export const TAILGATE_SOUND = {
	lufs: { down: -21, up: -24 },
	near: 8,
	halfAt: 16,
	fadeFrom: 45,
	far: 60,
	fadeInS: 0.005,
	fadeOutS: 0.04
} as const;

function falloff(
	distance: number,
	{
		near,
		halfAt,
		fadeFrom,
		far
	}: {
		readonly near: number;
		readonly halfAt: number;
		readonly fadeFrom: number;
		readonly far: number;
	}
): number {
	if (!Number.isFinite(distance) || distance < 0 || distance >= far) return 0;
	if (distance <= near) return 1;
	const inv = halfAt / (halfAt + (distance - near));
	const taper = distance > fadeFrom ? (far - distance) / (far - fadeFrom) : 1;
	return inv * taper;
}

/** Which clip plays for a tailgate moving `kind`. */
export function tailgateClip(kind: TailgateKind): EarthDoorClip {
	return kind === 'down' ? 'earth_tailgate_down' : 'earth_tailgate_up';
}

/** Linear gain for `earth_garage_door` heard `distance` metres from the garage doorway. */
export function garageDoorGain(distance: number): number {
	const scale = falloff(distance, GARAGE_DOOR_SOUND);
	if (scale <= 0) return 0;
	const base = 10 ** ((GARAGE_DOOR_SOUND.lufs - EARTH_DOOR_CLIPS.earth_garage_door.lufs) / 20);
	return base * scale;
}

/** Linear gain for Lunk's truck tailgate moving `kind`, heard `distance` metres from its tail. */
export function tailgateGain(kind: TailgateKind, distance: number): number {
	const scale = falloff(distance, TAILGATE_SOUND);
	if (scale <= 0) return 0;
	const clip = tailgateClip(kind);
	const base = 10 ** ((TAILGATE_SOUND.lufs[kind] - EARTH_DOOR_CLIPS[clip].lufs) / 20);
	return base * scale;
}
