/**
 * The GU-11's 55 mm brass clattering on the floor (#2226, #2310).
 *
 * Since #2310 each spent casing (core/gun/casings) is heard where and when it
 * strikes: one metallic ping per strike, the first loudest, the bounces
 * softer, damped on grass (`groundSurface`), silent when the pod is high in the
 * air. Pitch, brightness and level vary strike to strike so a sustained burst
 * never rings the same note twice running. Engine-free; src/ui/casingsAudio
 * plays it on the engine's bus.
 *
 * Until David's own recordings (`shells_1.wav`, `shells_2.wav`, #2327) are in
 * the repo, the ping is #2226's synth (a cloud builder could not fetch the
 * attachments): swapping the voice is the only change left.
 */
import type { CasingStrike } from '../gun/casings';

export type CasingSurface = 'concrete' | 'grass';

export const CASINGS = {
	/** Metres from the pod down to the floor: silent at or above this height. */
	maxHeightM: 25,
	/** Concurrent pings (each about 70 ms): 3 on low power, 6 on desktop. */
	voices: { lowPower: 3, desktop: 6 },
	/** Gain scale on grass relative to concrete/asphalt. */
	grassGain: 0.42,
	/** Bandpass brightness scale on grass relative to concrete/asphalt. */
	grassBrightness: 0.45,
	/** Base output gain on the engine SFX bus (taste:audio, a guess). */
	baseGain: 0.2,
	/** A strike this hard (m/s) plays at full level; softer ones scale down. */
	fullSpeed: 7,
	/** A bounce plays at most this share of a first strike. */
	bounceGain: 0.55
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

/**
 * `?gunbrass=on` (or 1, true): `view`. Opts into the GU-11's ejected brass,
 * seen and heard, in Guardian/Battloid (#2226, #2310); off by default until
 * David turns it on.
 */
export function pickGunBrass(search: string): boolean {
	const raw = new URLSearchParams(search).get('gunbrass')?.trim().toLowerCase();
	return raw === 'on' || raw === '1' || raw === 'true';
}

/**
 * The ping for one casing's strike on `surface`, `heightM` below the pod; null
 * when it is too far down to hear. `random` varies the note strike to strike.
 */
export function casingClink(
	strike: CasingStrike,
	surface: CasingSurface,
	heightM: number,
	random: () => number
): CasingCascade | null {
	if (!Number.isFinite(heightM) || heightM < 0 || heightM >= CASINGS.maxHeightM) return null;
	const grass = surface === 'grass';
	const hard = Math.min(1, strike.speed / CASINGS.fullSpeed);
	const level = (strike.first ? 1 : CASINGS.bounceGain) * (0.35 + 0.65 * hard);
	const heightFactor = 1 - (heightM / CASINGS.maxHeightM) * 0.55;
	const gain = CASINGS.baseGain * heightFactor * (grass ? CASINGS.grassGain : 1) * level;
	const freqHz = (1380 + random() * 540) * (grass ? 0.68 : 1) * (strike.first ? 1 : 1.06);
	return {
		surface,
		gain,
		pings: [
			{
				delayS: 0,
				freqHz,
				gain: 0.78 + random() * 0.22,
				// The sim bounces it: each strike is its own single ring.
				bounces: 0,
				brightness: grass ? CASINGS.grassBrightness : 0.7 + 0.3 * hard
			}
		]
	};
}
