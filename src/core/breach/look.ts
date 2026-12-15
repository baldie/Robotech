import type { SmokeTuning } from '../smoke/puffs';
import { length, sub, type Vec3 } from '../math';
import { NEW_SDF1_LAYOUT, type Breach } from '../mission/breach';
import { shipLength } from '../sdf1';

/**
 * How the breach looks (#195). `torn` is the wound: a jagged hole with the
 * city inside, smoke and sparks at its lip. `box` is the dark plane it
 * replaced (`?breach=off`). Only the look changes: the trigger window and the
 * collision notch (mission/breach.ts, collision/sdf1.ts) are the same for both.
 */
export type BreachLook = 'torn' | 'box';

export const DEFAULT_BREACH: BreachLook = 'torn';

/** `?breach=off` (or `box`) for the old dark plane; anything else is the torn hole. */
export function pickBreach(search: string): BreachLook {
	const value = new URLSearchParams(search).get('breach')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return value === 'off' || value === 'box' ? 'box' : DEFAULT_BREACH;
}

export interface BreachBudget {
	/** Live smoke puffs. */
	readonly smoke: number;
	/** Live sparks. */
	readonly sparks: number;
	/** Sparks in bursts (flashes), or a steady trickle at `sparkRate` a second. */
	readonly sparkBursts: boolean;
	readonly sparkRate: number;
	/** The city backdrop's texture, in pixels. */
	readonly backdrop: { readonly width: number; readonly height: number };
}

/**
 * What the wound may cost. The backdrop stays high resolution on every device
 * (the player flies right up to it); a low-power one gets half of it and
 * fewer particles. prefers-reduced-motion halves the sparks and drops the
 * bursts: they trickle out steadily instead of flashing (#201 review).
 */
export function breachBudget({
	lowPower,
	reducedMotion
}: {
	lowPower: boolean;
	reducedMotion: boolean;
}): BreachBudget {
	const sparks = lowPower ? 36 : 96;
	return {
		smoke: lowPower ? 20 : 48,
		sparks: reducedMotion ? Math.round(sparks / 2) : sparks,
		sparkBursts: !reducedMotion,
		sparkRate: reducedMotion ? 6 : 0,
		backdrop: lowPower ? { width: 2048, height: 512 } : { width: 4096, height: 1024 }
	};
}

/**
 * The lip's smoke (#1303): the intruder's cel puffs (core/smoke/puffs), the
 * wound's size, `capacity` of them, one laid as often as keeps the ring full.
 * Taste call (colour-lighting): a guess, not yet seen by David.
 */
export function breachSmoke(capacity: number): SmokeTuning {
	const lifeMs = 6000;
	return {
		lifeMs,
		spacing: Infinity,
		capacity,
		radius: [10, 36],
		rise: 6,
		everyMs: Math.round((lifeMs / capacity) * 1.05)
	};
}

/**
 * Beyond this the smoke and sparks are a few pixels at most: 1.5 km, against
 * a hole about 150 m across. They stop simulating out there, which also keeps
 * the fixed screenshots repeatable: they are random, and both the spawn (6 km
 * off) and the deck (1.9 km) lie outside it.
 */
export const EFFECTS_RANGE = shipLength(300);

/** Whether the camera at `eye` is near enough to the breach to run its particles. */
export function effectsAwake(eye: Vec3, breach: Breach = NEW_SDF1_LAYOUT.breach): boolean {
	return length(sub(eye, breach.center)) < EFFECTS_RANGE;
}
