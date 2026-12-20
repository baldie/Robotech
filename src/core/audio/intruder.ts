/**
 * The intruder's flight sound (#145): how far the Queadluun-Rau is from the
 * listener becomes the level and the side of its loop. Engine-free;
 * src/ui/engineAudio.ts plays what this says, through the engine's master bus.
 *
 * Taste call (taste:audio): the range is David's call (#1084, a few blocks);
 * every number below is a guess, cheap to change,
 * `?intruder=<dB>` trims the whole thing (`?intruder=off` silences it), and
 * `?rolloff=<dB per doubling>` tries another slope.
 */
import { cross, dot, length, sub, type Vec3 } from '../math';
import type { MissionState } from '../mission/sequencer';
import { pickLevel } from './engine';

/**
 * Inside this many metres it plays at full gain. The Queadluun-Rau stands
 * 16.75 m (Canon.md), so this is three of its heights; it is also wider than
 * the chase boom (32 m back, 8 up, core/camera/chase), so an intruder flying
 * level with the craft, wingtip to wingtip, is at full from the camera's ear.
 */
export const INTRUDER_CLOSE = 50;
/**
 * dB lost per doubling of distance past INTRUDER_CLOSE: real air (#1084). It
 * was 4.5 for the old 200-700 m chase; David wants it heard only within a few
 * blocks (2026-12-12), so it falls off clearly across them: -6 dB at 100 m,
 * -12 dB at 200 m, then the fade below takes it to nothing.
 */
export const ROLLOFF_DB_PER_DOUBLING = 6;
/**
 * Macross City's block pitch, street centre to street centre (core/city/layout
 * cityLayout): 122 m between the long streets, 157 m between the cross
 * streets, 142 m over both, measured over 40 seeds. The range below is in these.
 */
export const CITY_BLOCK_PITCH = 140;
/** The sound fades from here, a block and a half out (#1084). */
export const INTRUDER_FADE_FROM = 1.5 * CITY_BLOCK_PITCH;
/** Silent from here out: three blocks (#1084). */
export const INTRUDER_FAR = 3 * CITY_BLOCK_PITCH;
/**
 * Gain at full: the master (-11.2 LUFS) to about -16 LUFS, a little under the
 * music (-14.8) and about 6 dB over the player's own engine at full throttle
 * (core/audio/engine): right next to it, it is the loudest thing in the sky.
 */
export const INTRUDER_GAIN = 0.575;
/**
 * Take-off and landing fade the flight loop over about this long (#1865), ms:
 * the loop is only heard in the air (core/foes/pods podVoice), and never clicks.
 * engineAudio glides its gain with a time constant of a third of it.
 */
export const AIRBORNE_FADE_MS = 300;
/** How far it may pan towards one side: never fully, so it never leaves one ear. */
const PAN_WIDTH = 0.6;
/** Clamped Doppler playbackRate bounds (#2227). */
export const DOPPLER_MIN_RATE = 0.82;
export const DOPPLER_MAX_RATE = 1.22;
/** Effective speed of sound (m/s) for the flyby Doppler curve (#2227). */
export const DOPPLER_SOUND_SPEED = 340;
/** Full Doppler shift inside this distance (m); fades smoothly back to 1 by DOPPLER_FAR (#2227). */
export const DOPPLER_RANGE = 90;
/** Distance (m) beyond which the Doppler shift fades out to unity (#2227). */
export const DOPPLER_FAR = 180;
/** Maximum plausible frame-to-frame closing speed (m/s) before treating it as a camera cut (#2227). */
export const DOPPLER_CUT_SPEED = 600;

/**
 * Clamped Doppler playbackRate for a flyer closing at `radialSpeed` m/s
 * (positive approaching, negative receding) at `distance` metres (#2227).
 * Full shift inside `DOPPLER_RANGE`, smoothly fading to 1 by `DOPPLER_FAR`.
 */
export function dopplerRate(radialSpeed: number, distance = 0): number {
	if (!Number.isFinite(radialSpeed) || radialSpeed === 0) return 1;
	if (!Number.isFinite(distance) || distance < 0 || distance >= DOPPLER_FAR) return 1;
	const raw =
		radialSpeed >= DOPPLER_SOUND_SPEED
			? DOPPLER_MAX_RATE
			: DOPPLER_SOUND_SPEED / (DOPPLER_SOUND_SPEED - radialSpeed);
	const clamped = Math.min(DOPPLER_MAX_RATE, Math.max(DOPPLER_MIN_RATE, raw));
	if (distance <= DOPPLER_RANGE) return clamped;
	const t = (distance - DOPPLER_RANGE) / (DOPPLER_FAR - DOPPLER_RANGE);
	const weight = 1 - t * t * (3 - 2 * t);
	return 1 + (clamped - 1) * weight;
}

/**
 * Closing speed (m/s, positive approaching, negative receding) from two
 * consecutive frame distances `dtMs` apart (#2227). Returns 0 on the first
 * frame, on non-positive/invalid dt, or when the implied speed exceeds
 * `DOPPLER_CUT_SPEED` (a camera cut or target switch).
 */
export function closingSpeed(prevDistance: number | null, distance: number, dtMs: number): number {
	if (
		prevDistance === null ||
		!Number.isFinite(prevDistance) ||
		!Number.isFinite(distance) ||
		!(dtMs > 0) ||
		!Number.isFinite(dtMs)
	) {
		return 0;
	}
	const speed = ((prevDistance - distance) * 1000) / dtMs;
	if (!Number.isFinite(speed) || Math.abs(speed) > DOPPLER_CUT_SPEED) return 0;
	return speed;
}

/** 0-1: the level at `distance` metres, before INTRUDER_GAIN. */
export function intruderFalloff(distance: number, rolloff = ROLLOFF_DB_PER_DOUBLING): number {
	if (!(distance >= 0) || !Number.isFinite(distance)) return 0;
	if (distance >= INTRUDER_FAR) return 0;
	const law =
		distance <= INTRUDER_CLOSE
			? 1
			: (INTRUDER_CLOSE / distance) ** (rolloff / (20 * Math.log10(2)));
	if (distance <= INTRUDER_FADE_FROM) return law;
	const t = (distance - INTRUDER_FADE_FROM) / (INTRUDER_FAR - INTRUDER_FADE_FROM);
	return law * (1 - t * t * (3 - 2 * t));
}

/** Where the listener is: the camera's eye and view (core/camera/chase ChaseView). */
export interface Ear {
	readonly eye: Vec3;
	readonly target: Vec3;
	readonly up: Vec3;
}

export interface IntruderVoice {
	readonly gain: number;
	/** StereoPannerNode pan, -1 (left) to 1 (right). */
	readonly pan: number;
	/** Doppler playbackRate multiplier, clamped to [DOPPLER_MIN_RATE, DOPPLER_MAX_RATE] (#2227). */
	readonly rate?: number;
}

const SILENT: IntruderVoice = { gain: 0, pan: 0, rate: 1 };

/**
 * The intruder's voice this frame, drawn between `before` and `now` as the
 * renderer draws it. Silent before it spawns, once it is hidden inside the
 * ship, and after the run ends. The URL trim is applied where it plays.
 */
export function intruderVoice(
	before: MissionState,
	now: MissionState,
	alpha: number,
	ear: Ear | null,
	rolloff = ROLLOFF_DB_PER_DOUBLING,
	radialSpeed = 0
): IntruderVoice {
	const it = now.intruder;
	if (!ear || !it || !it.visible || now.phase === 'ended') return SILENT;
	const from = before.intruder?.position ?? it.position;
	const at = {
		x: from.x + (it.position.x - from.x) * alpha,
		y: from.y + (it.position.y - from.y) * alpha,
		z: from.z + (it.position.z - from.z) * alpha
	};
	return voiceAt(at, ear, rolloff, radialSpeed);
}

/**
 * The intruder's voice heard from `ear` with it at `at`: the chase's, and the
 * one leading the way into the city (#226, core/guide/lead).
 */
export function voiceAt(
	at: Vec3,
	ear: Ear | null,
	rolloff = ROLLOFF_DB_PER_DOUBLING,
	radialSpeed = 0
): IntruderVoice {
	if (!ear) return SILENT;
	const d = sub(at, ear.eye);
	const distance = length(d);
	const gain = INTRUDER_GAIN * intruderFalloff(distance, rolloff);
	// Right = up x forward (+X when looking down +Z with +Y up).
	const r = cross(ear.up, sub(ear.target, ear.eye));
	const rl = length(r);
	const side = distance > 1e-6 && rl > 1e-9 ? dot(r, d) / (rl * distance) : 0;
	return { gain, pan: PAN_WIDTH * side, rate: dopplerRate(radialSpeed, distance) };
}

/** Reads `intruder=off` (null) or `intruder=<dB>` (a trim); anything else is unity. */
export function pickIntruderLevel(search: string): number | null {
	return pickLevel(search, 'intruder');
}

/** Reads `rolloff=<dB per doubling>`, 1 to 12; anything else is the default. */
export function pickRolloff(search: string): number {
	const value = Number(new URLSearchParams(search).get('rolloff') ?? NaN);
	return value >= 1 && value <= 12 ? value : ROLLOFF_DB_PER_DOUBLING;
}

/**
 * `?flybydoppler=on` (or 1, true): `view`. Opts into the close-range Doppler
 * pitch shift on Zentraedi flyers (#2227); off by default until David turns it on.
 */
export function pickFlybyDoppler(search: string): boolean {
	const raw = new URLSearchParams(search).get('flybydoppler')?.trim().toLowerCase();
	return raw === 'on' || raw === '1' || raw === 'true';
}
