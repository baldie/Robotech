/**
 * Space ambience (#228): a soft whoosh when the craft banks, and a distant
 * battle bed under everything, so space is not deadly quiet. Engine-free;
 * src/ui/engineAudio.ts plays what this says, through the engine's master
 * bus, so the one mute and the hidden-tab suspend cover both.
 *
 * The sounds are David's picks (#228), both Freesound, both CC0 (CREDITS.md):
 * "Whoosh Fast Pass-By" by Qvantor and "Multiple Explosions/Fireworks Noisy"
 * by Rudmer_Rotteveel.
 *
 * Taste call (taste:audio): every number below is a guess, cheap to change.
 * `?whoosh=off` and `?ambience=off` silence each; `?whoosh=<dB>` and
 * `?ambience=<dB>` trim it.
 */
import { pickLevel } from './engine';

/*
 * Levels, against the engine: the jet sits near -24 LUFS at the default half
 * throttle and the music at -14.8 (core/audio/engine).
 *
 * The whoosh master measures -16.4 LUFS over its 1.3 s, peaking at -2.1 dBFS.
 * At 0.3 (-10.5 dB) a full-rate bank lands near -27 LUFS: a few dB under the
 * half-throttle jet, heard as motion, never a blast.
 */
/** Whoosh gain at a full-rate bank. */
export const WHOOSH_GAIN = 0.3;
/**
 * The battle loop is compressed when it is encoded (tools/audio/sfx-loops),
 * and folded to mono: -37.3 LUFS, its loudest second -30.5 and its peak -5.6 dBFS. At
 * 0.7 (-3.1 dB) it averages about -41 LUFS, some 17 dB under the
 * half-throttle jet, and its loudest thump stays about 10 dB under it, and
 * further under the afterburner: always there, never competing.
 */
/**
 * A stray salvo crossing the nose (#262): the whoosh an octave down, and
 * again lower and a beat later, stacked into a hiss and rumble. Seconds after
 * it fires that each starts: the missiles come on screen from the left.
 */
export const STRAY_LAYERS = [
	{ rate: 0.5, at: 0.3 },
	{ rate: 0.38, at: 0.45 }
] as const;
/** The stack's level on the whoosh bus: louder than a bank, it is a whole swarm. */
export const STRAY_GAIN = 0.8;
/** Panned from this far left to as far right, from and to these seconds after it fires. */
export const STRAY_PAN = 0.8;
export const STRAY_PAN_FROM = 0.3;
export const STRAY_PAN_TO = 2.4;

export const AMBIENCE_GAIN = 0.7;
/** The battle is far off: its crackle is filtered away, leaving thumps and rumble. */
export const AMBIENCE_LOWPASS_HZ = 1800;
/** Seconds the battle takes to fade in after the launch press: it is found, not switched on. */
export const AMBIENCE_FADE_IN_S = 4;

/** |turn| (0-1, the held roll or yaw rate, turnRate) past which a bank whooshes. */
export const WHOOSH_ON = 0.5;
/** |turn| under which the stick counts as let go, and the next bank whooshes afresh. */
export const WHOOSH_OFF = 0.2;
/** Never two whooshes closer than this, however fast the stick flicks. */
export const WHOOSH_GAP_MS = 600;
/** A held roll whooshes again this often, so a long roll is not silent... */
export const WHOOSH_REPEAT_MS = 2000;
/** ...and softer, so it does not nag. */
export const WHOOSH_REPEAT_GAIN = 0.6;
/** playbackRate at the slowest and fastest bank that whooshes: a harder roll is a brighter rush. */
const SLOW_RATE = 0.9;
const FAST_RATE = 1.08;

/** One whoosh to play: its gain (before the `?whoosh=` trim) and playbackRate. */
export interface Whoosh {
	readonly gain: number;
	readonly rate: number;
}

export interface WhooshState {
	/** True once the stick has been let go: the next bank is a fresh one. */
	readonly armed: boolean;
	/** The side of the last whoosh: -1, 1, or 0 when let go. */
	readonly side: number;
	/** Milliseconds since the last whoosh. */
	readonly sinceMs: number;
}

export const WHOOSH_IDLE: WhooshState = { armed: true, side: 0, sinceMs: Infinity };

function whoosh(magnitude: number, scale: number): Whoosh {
	const t = Math.min(1, magnitude);
	const fast = (t - WHOOSH_ON) / (1 - WHOOSH_ON);
	return { gain: WHOOSH_GAIN * t * scale, rate: SLOW_RATE + (FAST_RATE - SLOW_RATE) * fast };
}

/**
 * Advances the whoosh by one frame of the turn (turnRate of core/run's held
 * roll and yaw, -1..1: the flight model turns each straight into a rate). A bank whooshes as it
 * passes WHOOSH_ON, or as it reverses through to the other side; a held roll
 * repeats every WHOOSH_REPEAT_MS, softer. Hysteresis (WHOOSH_OFF) keeps a
 * wobbling tilt or drag from retriggering, and WHOOSH_GAP_MS bounds the rate.
 */
export function stepWhoosh(
	state: WhooshState,
	roll: number,
	dtMs: number
): { state: WhooshState; whoosh: Whoosh | null } {
	const magnitude = Number.isFinite(roll) ? Math.abs(roll) : 0;
	const sinceMs = state.sinceMs + (dtMs > 0 ? dtMs : 0);
	if (magnitude < WHOOSH_OFF) return { state: { armed: true, side: 0, sinceMs }, whoosh: null };
	if (magnitude < WHOOSH_ON) return { state: { ...state, sinceMs }, whoosh: null };
	const side = Math.sign(roll);
	const fresh = state.armed || (state.side !== 0 && side !== state.side);
	if (fresh && sinceMs >= WHOOSH_GAP_MS) {
		return { state: { armed: false, side, sinceMs: 0 }, whoosh: whoosh(magnitude, 1) };
	}
	if (!fresh && sinceMs >= WHOOSH_REPEAT_MS) {
		return {
			state: { armed: false, side, sinceMs: 0 },
			whoosh: whoosh(magnitude, WHOOSH_REPEAT_GAIN)
		};
	}
	return { state: { ...state, sinceMs }, whoosh: null };
}

/**
 * How hard the craft turns, for the whoosh (#228 review): the larger of the
 * held roll and yaw (each -1..1), with its side. The keys and pad bumpers
 * roll; phone tilt, touch drag and the mouse turn by yaw alone, so both must
 * count or most players would never hear it.
 */
export function turnRate(roll: number, yaw: number): number {
	const r = Number.isFinite(roll) ? roll : 0;
	const y = Number.isFinite(yaw) ? yaw : 0;
	return Math.abs(y) > Math.abs(r) ? y : r;
}

/** Reads `whoosh=off` (null) or `whoosh=<dB>` (a trim); anything else is unity. */
export function pickWhooshLevel(search: string): number | null {
	return pickLevel(search, 'whoosh');
}

/** Reads `ambience=off` (null) or `ambience=<dB>` (a trim); anything else is unity. */
export function pickAmbienceLevel(search: string): number | null {
	return pickLevel(search, 'ambience');
}
