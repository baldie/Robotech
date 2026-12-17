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
}

const SILENT: IntruderVoice = { gain: 0, pan: 0 };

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
	rolloff = ROLLOFF_DB_PER_DOUBLING
): IntruderVoice {
	const it = now.intruder;
	if (!ear || !it || !it.visible || now.phase === 'ended') return SILENT;
	const from = before.intruder?.position ?? it.position;
	const at = {
		x: from.x + (it.position.x - from.x) * alpha,
		y: from.y + (it.position.y - from.y) * alpha,
		z: from.z + (it.position.z - from.z) * alpha
	};
	return voiceAt(at, ear, rolloff);
}

/**
 * The intruder's voice heard from `ear` with it at `at`: the chase's, and the
 * one leading the way into the city (#226, core/guide/lead).
 */
export function voiceAt(
	at: Vec3,
	ear: Ear | null,
	rolloff = ROLLOFF_DB_PER_DOUBLING
): IntruderVoice {
	if (!ear) return SILENT;
	const d = sub(at, ear.eye);
	const distance = length(d);
	const gain = INTRUDER_GAIN * intruderFalloff(distance, rolloff);
	// Right = up x forward (+X when looking down +Z with +Y up).
	const r = cross(ear.up, sub(ear.target, ear.eye));
	const rl = length(r);
	const side = distance > 1e-6 && rl > 1e-9 ? dot(r, d) / (rl * distance) : 0;
	return { gain, pan: PAN_WIDTH * side };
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
