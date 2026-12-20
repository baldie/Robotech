/**
 * Pure state machine for GU-11 55 mm brass casing clatter (#2226).
 * Stub for TDD gate: returns idle/inert values until implemented.
 */

export type CasingSurface = 'concrete' | 'grass';
export type CasingForm = 'fighter' | 'guardian' | 'battloid' | 'foot';

export const CASINGS = {
	maxHeightM: 25,
	voices: { lowPower: 1, desktop: 2 },
	burstReleaseMs: 140,
	cooldownMs: 320,
	pingsMin: 3,
	pingsMax: 5,
	grassGain: 0.42,
	grassBrightness: 0.45
} as const;

export interface CasingPing {
	readonly delayS: number;
	readonly freqHz: number;
	readonly gain: number;
	readonly bounces: number;
	readonly brightness: number;
}

export interface CasingCascade {
	readonly surface: CasingSurface;
	readonly gain: number;
	readonly pings: readonly CasingPing[];
}

export interface CasingInput {
	readonly nowMs: number;
	readonly fired: number;
	readonly form: CasingForm;
	readonly inCity: boolean;
	readonly heightM: number;
	readonly surface: CasingSurface;
}

export interface CasingState {
	readonly firing: boolean;
	readonly shotsInBurst: number;
	readonly lastShotMs: number | null;
	readonly lastCascadeMs: number | null;
	readonly lastSurface: CasingSurface;
	readonly lastHeightM: number;
}

export const CASINGS_IDLE: CasingState = {
	firing: false,
	shotsInBurst: 0,
	lastShotMs: null,
	lastCascadeMs: null,
	lastSurface: 'concrete',
	lastHeightM: 0
};

/**
 * `?gunbrass=on` (or 1, true): `view`. Opts into the GU-11 55 mm brass casing
 * clatter in Guardian/Battloid (#2226); off by default until David turns it on.
 */
export function pickGunBrass(_search: string): boolean {
	return false;
}

/**
 * Advances the casing-clatter state machine for one frame/step.
 */
export function stepCasings(
	state: CasingState,
	_input: CasingInput,
	_random: () => number = Math.random
): { state: CasingState; play: CasingCascade | null } {
	return { state, play: null };
}
