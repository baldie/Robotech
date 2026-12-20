/**
 * Pure state machine for GU-11 55 mm brass casing clatter (#2226).
 *
 * When the pilot fires a burst from the Howard GU-11 gun pod in Guardian or
 * Battloid while standing or hovering low (< 25 m) over Macross City's street
 * or a rooftop, releasing the trigger schedules 3-5 staggered metallic casing
 * impacts (damped on grass via `groundSurface`, silent high in the air or in
 * space).
 */

export type CasingSurface = 'concrete' | 'grass';
export type CasingForm = 'fighter' | 'guardian' | 'battloid' | 'foot';

export const CASINGS = {
	/** Metres above street/roof; silent at or above this height. */
	maxHeightM: 25,
	/** Concurrent cascade voice caps (1 on low power, 2 on desktop). */
	voices: { lowPower: 1, desktop: 2 },
	/** Silence after the last shot (ms) that counts as releasing the trigger. */
	burstReleaseMs: 140,
	/** Minimum gap (ms) between cascades so rapid tapping does not spam voices. */
	cooldownMs: 320,
	/** Staggered metallic pings per cascade. */
	pingsMin: 3,
	pingsMax: 5,
	/** Gain scale on grass relative to concrete/asphalt. */
	grassGain: 0.42,
	/** Bandpass brightness scale on grass relative to concrete/asphalt. */
	grassBrightness: 0.45,
	/** Base output gain on the engine SFX bus (taste:audio, a guess). */
	baseGain: 0.22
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
export function pickGunBrass(search: string): boolean {
	const raw = new URLSearchParams(search).get('gunbrass')?.trim().toLowerCase();
	return raw === 'on' || raw === '1' || raw === 'true';
}

function isEligible(input: CasingInput): boolean {
	return (
		input.inCity &&
		(input.form === 'guardian' || input.form === 'battloid') &&
		Number.isFinite(input.heightM) &&
		input.heightM >= 0 &&
		input.heightM < CASINGS.maxHeightM
	);
}

/**
 * Advances the casing-clatter state machine for one frame/step.
 */
export function stepCasings(
	state: CasingState,
	input: CasingInput,
	random: () => number
): { state: CasingState; play: CasingCascade | null } {
	const eligible = isEligible(input);

	// A clock that went backwards (new run/context) clears previous timestamps.
	const lastCascadeMs =
		state.lastCascadeMs !== null && input.nowMs < state.lastCascadeMs ? null : state.lastCascadeMs;

	if (input.fired > 0) {
		if (!eligible) {
			return {
				state: {
					...state,
					firing: false,
					shotsInBurst: 0,
					lastShotMs: null,
					lastCascadeMs
				},
				play: null
			};
		}
		return {
			state: {
				firing: true,
				shotsInBurst: state.firing ? state.shotsInBurst + input.fired : input.fired,
				lastShotMs: input.nowMs,
				lastCascadeMs,
				lastSurface: input.surface,
				lastHeightM: input.heightM
			},
			play: null
		};
	}

	if (!state.firing || state.lastShotMs === null) {
		return {
			state: lastCascadeMs === state.lastCascadeMs ? state : { ...state, lastCascadeMs },
			play: null
		};
	}

	if (!eligible) {
		return {
			state: {
				...state,
				firing: false,
				shotsInBurst: 0,
				lastShotMs: null,
				lastCascadeMs
			},
			play: null
		};
	}

	const sinceShot = input.nowMs - state.lastShotMs;
	if (sinceShot < 0) {
		return {
			state: { ...CASINGS_IDLE },
			play: null
		};
	}
	if (sinceShot < CASINGS.burstReleaseMs) {
		return { state, play: null };
	}

	// Trigger released: check cooldown.
	const cooledDown = lastCascadeMs === null || input.nowMs - lastCascadeMs >= CASINGS.cooldownMs;
	if (!cooledDown) {
		return {
			state: {
				...state,
				firing: false,
				shotsInBurst: 0,
				lastShotMs: null,
				lastCascadeMs
			},
			play: null
		};
	}

	const surface = input.surface;
	const heightM = input.heightM;
	const heightFactor = 1 - (heightM / CASINGS.maxHeightM) * 0.55;
	const surfaceGain = surface === 'grass' ? CASINGS.grassGain : 1;
	const brightness = surface === 'grass' ? CASINGS.grassBrightness : 1;
	const gain = CASINGS.baseGain * heightFactor * surfaceGain;

	// 3-5 staggered pings, scaled gently by burst length + small random spread.
	const span = CASINGS.pingsMax - CASINGS.pingsMin;
	const burstBonus = Math.min(span, Math.floor((state.shotsInBurst - 1) / 3));
	const count = Math.min(
		CASINGS.pingsMax,
		Math.max(CASINGS.pingsMin, CASINGS.pingsMin + Math.floor(random() * (burstBonus + 1)))
	);

	const baseDelayS = 0.03 + (heightM / CASINGS.maxHeightM) * 0.12;
	const pings: CasingPing[] = [];
	let cursorS = baseDelayS;
	for (let i = 0; i < count; i++) {
		if (i > 0) cursorS += 0.042 + random() * 0.045;
		const baseFreq = 1380 + random() * 540;
		const freqHz = baseFreq * (surface === 'grass' ? 0.68 : 1);
		const pingGain = (0.78 + random() * 0.22) * (1 - i * 0.08);
		pings.push({
			delayS: cursorS,
			freqHz,
			gain: pingGain,
			bounces: 2,
			brightness
		});
	}

	return {
		state: {
			firing: false,
			shotsInBurst: 0,
			lastShotMs: null,
			lastCascadeMs: input.nowMs,
			lastSurface: surface,
			lastHeightM: heightM
		},
		play: {
			surface,
			gain,
			pings
		}
	};
}
