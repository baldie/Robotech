/**
 * The targeting beacon's sound (#927): David's own `beacon_loop.wav`, a 3.4 s
 * pulse, looped whole from the beacon (core/beacon). Engine-free;
 * src/ui/beaconAudio plays what this says on the engine's bus, so the Sound
 * mute, the hidden-tab suspend and the MIA hush cover it.
 *
 * Both ends of the file are near silent (about -43 and -49 dB RMS over their
 * last 50 ms, against -10 in the middle) and its first and last samples meet,
 * so it loops whole with no crossfade and no click, as the repair's does: the
 * seam falls in the quiet between pulses.
 *
 * It sounds from the beacon wherever it is: quietly in the pilot's hand while
 * it is carried, from the roof once it is planted until the strike is over,
 * and from its shelf or where it was dropped not at all (it is off).
 *
 * Taste call (taste:audio): the sound is David's; where it plays, the level
 * and the fall-off are guesses, cheap to change.
 */
import type { Vec3 } from '../math';

/** The headroom it is encoded with (dB): the file peaks at -0.5 dBFS, and AAC overshoots. */
export const BEACON_HEADROOM_DB = 4;

/**
 * The file as shipped (assets/audio/sfx/beacon_loop.ogg; 48 kHz stereo,
 * BEACON_HEADROOM_DB under the WAV), measured with ffmpeg's ebur128.
 */
export const BEACON_CLIP = {
	name: 'beacon_loop',
	lufs: -17.9,
	seconds: 3.4
} as const;

export const BEACON_SOUND = {
	/** Where it lands at the ear right beside it, in LUFS: under the footsteps' -31 and the repair's -24. */
	lufs: -27,
	/** Carried, it is this many dB quieter: in the pilot's hand, not a call to the street. */
	carriedDb: -8,
	/** Full within this (m), then falling 6 dB a doubling... */
	near: 6,
	/** ...and gone by this (m). */
	far: 160,
	/** Seconds it fades in or out over. */
	fadeS: 0.15
} as const;

/** The linear gain that lands the file at `lufs`. */
export function beaconGain(lufs: number = BEACON_SOUND.lufs): number {
	return 10 ** ((lufs - BEACON_CLIP.lufs) / 20);
}

/** Where the listener is: the camera's eye and view. */
export interface BeaconEar {
	readonly eye: Vec3;
	readonly target: Vec3;
	readonly up: Vec3;
}

/**
 * The beacon's voice at `at` heard from `ear`: its gain (0 silent) and pan
 * (-1 left to 1 right). `carried`: in the pilot's hand, centred and quieter.
 */
export function beaconVoice(
	at: Vec3 | null,
	ear: BeaconEar | null,
	carried: boolean,
	t = BEACON_SOUND
): { gain: number; pan: number } {
	if (!at || !ear) return { gain: 0, pan: 0 };
	if (carried) return { gain: beaconGain(t.lufs + t.carriedDb), pan: 0 };
	const dx = at.x - ear.eye.x,
		dy = at.y - ear.eye.y,
		dz = at.z - ear.eye.z;
	const d = Math.hypot(dx, dy, dz);
	if (d >= t.far) return { gain: 0, pan: 0 };
	const law = d <= t.near ? 1 : t.near / d;
	// Fades smoothly to nothing over the last half of its reach.
	const k = Math.max(0, (d - t.far / 2) / (t.far / 2));
	const fade = 1 - k * k * (3 - 2 * k);
	// Right = up x forward.
	const fx = ear.target.x - ear.eye.x,
		fy = ear.target.y - ear.eye.y,
		fz = ear.target.z - ear.eye.z;
	const rx = ear.up.y * fz - ear.up.z * fy,
		ry = ear.up.z * fx - ear.up.x * fz,
		rz = ear.up.x * fy - ear.up.y * fx;
	const rl = Math.hypot(rx, ry, rz);
	const side = d > 1e-6 && rl > 1e-9 ? (rx * dx + ry * dy + rz * dz) / (rl * d) : 0;
	return { gain: beaconGain() * law * fade, pan: 0.8 * side };
}
