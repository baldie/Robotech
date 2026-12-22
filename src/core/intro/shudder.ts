/**
 * The catapult's shudder (#168): a sharp jolt as the shuttle fires, then a
 * rumble that dies away down the deck. It shakes the chase camera's aim the
 * way a hull graze does (core/collision/shake shakeView), but it is a function
 * of the stroke's own clock rather than a decaying state, so every launch
 * shakes the same and a replay needs no reset. The catapult sound
 * (src/ui/engineAudio.ts) fires on the same step, its transient on the jolt.
 */
import type { Shake } from '../collision/shake';
import type { IntroState } from './launch';

export interface ShudderTuning {
	/** Aim offset at the kick, metres: the jolt. */
	jolt: number;
	/** Seconds for the jolt to fall to 1/e. Short: it is the hit. */
	joltDecay: number;
	/** Aim offset of the rumble under the jolt, metres. */
	rumble: number;
	/** Seconds for the rumble to fall to 1/e: it lasts most of the stroke. */
	rumbleDecay: number;
	/** Scale under `prefers-reduced-motion`. */
	reducedMotion: number;
}

/**
 * Taste call (pacing): every value is a guess. A graze shakes 0.25 m when it
 * scrapes and up to 2 m when it hits; the kick sits between, and the rumble at
 * a scrape's level. The rumble's decay brings it under the graze shake's REST
 * by the handover, so the shake ends without a visible cut (longer since the
 * run did, #2457).
 */
export const defaultShudder: ShudderTuning = {
	jolt: 0.9,
	joltDecay: 0.05,
	rumble: 0.25,
	rumbleDecay: 1.65,
	reducedMotion: 0.25
};

/** The shudder's amplitude `ms` into the stroke. */
export function shudderAt(ms: number, tuning: ShudderTuning = defaultShudder, scale = 1): number {
	if (scale === 0) return 0;
	const s = ms / 1000;
	const jolt = tuning.jolt * Math.exp(-s / tuning.joltDecay);
	const rumble = tuning.rumble * Math.exp(-s / tuning.rumbleDecay);
	return scale * (jolt + rumble);
}

/**
 * The shake to draw this frame: the stroke's clock plus `sinceStepMs`, the
 * time drawn past the last step. None off the stroke.
 */
export function catapultShudder(
	intro: IntroState | null,
	sinceStepMs: number,
	scale: number,
	tuning: ShudderTuning = defaultShudder
): Shake {
	if (intro?.phase !== 'launch') return { amplitude: 0, time: 0 };
	const time = intro.phaseMs + sinceStepMs;
	return { amplitude: shudderAt(time, tuning, scale), time };
}

/** The largest `?shudder=` scale taken: anything more is a typo. */
const MAX_SCALE = 4;

/**
 * `?shudder=<scale>` (or `off`) to try it stronger, weaker or not at all;
 * `prefers-reduced-motion` cuts whatever it is to a quarter.
 */
export function pickShudderScale(
	search: string,
	reducedMotion: boolean,
	tuning: ShudderTuning = defaultShudder
): number {
	const raw = new URLSearchParams(search).get('shudder')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	const asked = raw === 'off' ? 0 : raw ? Number(raw) : NaN;
	const scale = asked >= 0 && asked <= MAX_SCALE ? asked : 1;
	return reducedMotion ? scale * tuning.reducedMotion : scale;
}
