/**
 * The trams' sounds (#1016): David's `monorail_movement`, looped from each
 * moving train, its level and pitch following the train's speed, heard from
 * where the train is; and his `arrival_and_departure_chime`, once as a train
 * arrives at a station and again as its doors begin to close to leave it
 * (core/audio/film FILM_USES.tramChime). Engine-free; src/ui/tramAudio plays
 * the loop on the engine's bus, so the Sound mute, the hidden-tab suspend
 * and the MIA hush cover it.
 *
 * Taste call (taste:audio): the sounds are David's; the levels, the pitch's
 * range and the fall-off are guesses, not yet heard by him.
 */
import type { Vec3 } from '../math';

/**
 * The loop as shipped (assets/audio/sfx/monorail_movement_loop.ogg; 48 kHz
 * stereo, from the 4 s WAV with a 0.3 s crossfade), measured with ffmpeg's
 * ebur128 on the shipped Ogg: -23.5 LUFS, peak -8.0 dBFS.
 */
export const TRAM_CLIP = {
	name: 'monorail_movement_loop',
	lufs: -23.5
} as const;

export const TRAM_SOUND = {
	/**
	 * Where the loop lands at the ear right beside a train at its top speed, in
	 * LUFS. Was -25 (gain 0.84), a shade under the jet at half throttle (-24);
	 * David asked for it louder in transit (#1242), so +6 dB: -19 (gain 1.68),
	 * the loop's peak then at -3.5 dBFS, still clear of clipping.
	 */
	lufs: -19,
	/** Under this speed (m/s) it is silent: a train standing makes no sound. */
	still: 0.3,
	/** The loop's rate at a crawl and at the top speed: it climbs as the train speeds up. */
	rate: { slow: 0.7, top: 1.05 },
	/** Full within this (m) of the train, then falling 6 dB a doubling... */
	near: 10,
	/** ...and gone by this (m). */
	far: 260,
	/** Seconds the level and pitch glide over. */
	glideS: 0.12,
	/** The chime: full within this (m) of the train, then as 1/distance. */
	chimeNear: 12
} as const;

/** The linear gain that lands the loop at `lufs`. */
export function tramGain(lufs: number = TRAM_SOUND.lufs): number {
	return 10 ** ((lufs - TRAM_CLIP.lufs) / 20);
}

/** Where the listener is: the camera's eye and view. */
export interface TramEar {
	readonly eye: Vec3;
	readonly target: Vec3;
	readonly up: Vec3;
}

/** How far right of the ear `at` is, -1..1 (0 when on top of it). */
function sideOf(at: Vec3, ear: TramEar): number {
	const dx = at.x - ear.eye.x,
		dy = at.y - ear.eye.y,
		dz = at.z - ear.eye.z;
	const d = Math.hypot(dx, dy, dz);
	const fx = ear.target.x - ear.eye.x,
		fy = ear.target.y - ear.eye.y,
		fz = ear.target.z - ear.eye.z;
	const rx = ear.up.y * fz - ear.up.z * fy,
		ry = ear.up.z * fx - ear.up.x * fz,
		rz = ear.up.x * fy - ear.up.y * fx;
	const rl = Math.hypot(rx, ry, rz);
	return d > 1e-6 && rl > 1e-9 ? (rx * dx + ry * dy + rz * dz) / (rl * d) : 0;
}

/**
 * A train's voice: at `at` (its middle), going `speed` m/s (its top speed
 * `top`), heard from `ear`. Its gain (0 silent), pan (-1 left .. 1 right) and
 * playback rate. The level rises with the speed's square root, so the start
 * is heard soon after the doors shut and the train eases away.
 */
export function tramVoice(
	at: Vec3,
	speed: number,
	top: number,
	ear: TramEar | null,
	t = TRAM_SOUND
): { gain: number; pan: number; rate: number } {
	const v = Math.abs(speed);
	const k = Math.min(1, v / top);
	const rate = t.rate.slow + (t.rate.top - t.rate.slow) * k;
	if (!ear || v < t.still) return { gain: 0, pan: 0, rate };
	const d = Math.hypot(at.x - ear.eye.x, at.y - ear.eye.y, at.z - ear.eye.z);
	if (d >= t.far) return { gain: 0, pan: 0, rate };
	const law = d <= t.near ? 1 : t.near / d;
	const f = Math.max(0, (d - t.far / 2) / (t.far / 2));
	const fade = 1 - f * f * (3 - 2 * f);
	// Within the train (the pilot in a car) the sound is all round: centred.
	const pan = d <= t.near / 2 ? 0 : 0.8 * sideOf(at, ear);
	return { gain: tramGain() * Math.sqrt(k) * law * fade, pan, rate };
}

/** The chime's level `d` metres from the train, 0..1 of FILM_USES.tramChime's. */
export function tramChimeFalloff(d: number): number {
	return TRAM_SOUND.chimeNear / Math.max(d, TRAM_SOUND.chimeNear);
}

/** The chime's pan from the train at `at`. */
export function tramChimePan(at: Vec3, ear: TramEar | null): number {
	if (!ear) return 0;
	const d = Math.hypot(at.x - ear.eye.x, at.z - ear.eye.z);
	return d <= TRAM_SOUND.near / 2 ? 0 : 0.8 * sideOf(at, ear);
}
