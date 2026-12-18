/**
 * When a foe's joints sound (#482): David's actuator plays as an enemy turns
 * sharply, pivots or swings its aim. Engine-free; guide/roam keeps a `Creak`
 * on every foe loose in the city and says which step a turn started, and
 * core/audio/foes decides how that is heard.
 *
 * Only the start of a turn sounds: a turn is on once the foe swings faster
 * than `onDegS`, and lasts until it slows under `offDegS`, so a long swing is
 * one actuator, not a rattle. Two starts closer than `gapMs` are one.
 * Taste call (taste:audio): the numbers are guesses, cheap to change.
 */
import type { Quat } from '../math';

export const CREAK = {
	/** A turn starts above this, degrees a second: a corner, a pivot to a target, an aim swung to a new wall. */
	onDegS: 50,
	/** ...and is over under this. */
	offDegS: 20,
	/** One foe sounds at most this often, ms. */
	gapMs: 1200
} as const;

export interface Creak {
	/** Mid-turn: it has swung past `onDegS` and not yet slowed under `offDegS`. */
	readonly turning: boolean;
	/** Ms since its actuator last sounded; null before it has (#1979: JSON-safe). */
	readonly sinceMs: number | null;
}

export const CREAK_IDLE: Creak = { turning: false, sinceMs: null };

/** Degrees a second turned between orientations `a` and `b`, `dtMs` apart. */
export function turnRate(a: Quat, b: Quat, dtMs: number): number {
	if (!(dtMs > 0)) return 0;
	const d = Math.min(1, Math.abs(a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w));
	return ((2 * Math.acos(d) * 180) / Math.PI / dtMs) * 1000;
}

/** One step: whether a turn starts and sounds at `degS` degrees a second. */
export function stepCreak(
	creak: Creak,
	degS: number,
	dtMs: number,
	tuning: typeof CREAK = CREAK
): { creak: Creak; sounds: boolean } {
	const sinceMs = creak.sinceMs === null ? null : creak.sinceMs + Math.max(0, dtMs);
	const starts = !creak.turning && degS >= tuning.onDegS;
	const turning = creak.turning ? degS > tuning.offDegS : starts;
	const sounds = starts && (sinceMs === null || sinceMs >= tuning.gapMs);
	return { creak: { turning, sinceMs: sounds ? 0 : sinceMs }, sounds };
}
