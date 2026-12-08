import { length, sub, type Vec3 } from '../math';
import { SDF1_BREACH } from '../mission/breach';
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
	return value === 'off' || value === 'box' ? 'box' : DEFAULT_BREACH;
}

export interface BreachBudget {
	/** Live smoke puffs. */
	readonly smoke: number;
	/** Live sparks. */
	readonly sparks: number;
	/** The city backdrop's texture, in pixels. */
	readonly backdrop: { readonly width: number; readonly height: number };
}

/**
 * What the wound may cost. The backdrop stays high resolution on every device
 * (the player flies right up to it); a low-power one gets half of it and
 * fewer particles, and prefers-reduced-motion halves the flicker of the sparks.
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
		backdrop: lowPower ? { width: 2048, height: 512 } : { width: 4096, height: 1024 }
	};
}

/**
 * Beyond this the smoke and sparks are a pixel or less: 2 km, against a hole
 * about 250 m across. They stop simulating out there, which also keeps the
 * fixed screenshots from the spawn (6 km off) repeatable.
 */
export const EFFECTS_RANGE = shipLength(400);

/** Whether the camera at `eye` is near enough to the breach to run its particles. */
export function effectsAwake(eye: Vec3): boolean {
	return length(sub(eye, SDF1_BREACH.center)) < EFFECTS_RANGE;
}
