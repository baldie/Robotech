/**
 * Deep sand at the edge of the Earth map (#3463; the deep sand itself is #3445):
 * two sounds for when the sand takes hold, both made in code from seeded noise
 * because David brought no files for these and said to make them where no city
 * sound fits (#3480 A). Nothing here is from the show or a game, and neither
 * shares the Invid's clicks, metal rings or throat formants (#3433).
 *
 * - **Wheels bogging down:** a 5 s seamless loop of heavy, uneven churning and
 *   coarse sand spray, rising quickly as soon as the Cyclone hits deep sand so
 *   you hear the sand grab before you notice you've slowed down, then growing
 *   heavier and grittier the deeper it gets.
 * - **Boots in deep sand:** four ~0.42 s takes of a soft, muffled sink into
 *   loose sand followed by a dry granular drag out, never repeating back to
 *   back. Plays on foot (and under Cyclone armour's boots) in deep sand; firm
 *   sand keeps David's grass step, and Macross City and space are untouched.
 *
 * Engine-free, deterministic, no state of its own. `src/ui/deepSandAudio.ts`
 * plays what this says on the engine's bus.
 *
 * Taste call (taste:audio): the synthesis, levels, curves and mix are guesses,
 * not yet heard by David. If he brings recordings, they win.
 */
import { standsArmoured, type Drive } from '../drive';
import { clamp } from '../math';
import { LANDING_FULL, LANDING_GAIN, LANDING_RATE, STEP_JITTER, type StepSurface } from './steps';
import { dies, glide, levelled, looped, swell, synth, SYNTH_RATE, type Band } from './invidSynth';

export { SYNTH_RATE };

/** Number of distinct boot-step takes synthesised for deep sand (#3463). */
export const DEEP_SAND_STEP_TAKES = 4;

export const DEEP_SAND = {
	wheels: {
		/** Loop length, seconds, after the crossfade is laid over the start. */
		loopS: 5,
		/** Seconds of tail crossfaded over the start for a seamless join. */
		fadeS: 0.5,
		/**
		 * Calibrated loudness at full bog (LUFS-like, ./invidSynth `loudness`):
		 * beside the Cyclone's standing/bogged Glass hum (-20 LUFS) so it cuts
		 * through the storm wind and tells you to turn round, phone speakers included.
		 */
		lufs: -19,
		/** Speed (m/s) under which the wheels are at rest and silent. */
		stillSpeed: 0.25,
		/** Speed (m/s) at which the churn reaches full wheel motion (under SOFT.slowest = 5). */
		fullSpeed: 2.5,
		/**
		 * Concave depth curve (`bog ** curve`): catches early so you hear the sand
		 * take hold before you notice you've slowed down.
		 */
		depthCurve: 0.55,
		/** Extra churning intensity when flooring boost against the bog. */
		boostGain: 0.18,
		/** Playback rate range: heavier/deeper as bog grows, brisker at entry or under boost. */
		rate: { base: 0.78, speed: 0.34, bogDrop: 0.55, boost: 0.12 },
		/** Low-pass cutoff (Hz), opening up with gritty spray as the sand deepens. */
		cutoffHz: { shallow: 1800, deep: 4400 },
		/** Seconds gain, rate and filter glide over, and fade out over when leaving sand or stopping. */
		glideS: 0.12
	},
	step: {
		/** Length of each boot-step take, seconds (~0.4 s). */
		seconds: 0.42,
		/**
		 * Calibrated loudness (LUFS-like): louder than firm sand's grass step (-36)
		 * so each sink-and-drag reads over the storm wind and on a phone speaker,
		 * while staying well below gunfire and Invid warnings.
		 */
		lufs: -28,
		/** Slightly heavier weight for Cyclone armour boots slogging through deep sand. */
		armourWeight: 1.25,
		/** Pitch jitter either way, like `STEP_JITTER`. */
		jitter: STEP_JITTER
	}
} as const;

/** What the looping wheels voice should sound like this frame; null = silent. */
export interface DeepSandWheelsVoice {
	/** Linear gain on the calibrated loop. */
	readonly gain: number;
	/** Playback rate of the loop. */
	readonly rate: number;
	/** Low-pass filter cutoff, Hz. */
	readonly cutoffHz: number;
}

/**
 * The wheels churning in deep sand for the driven vehicle `d` at `bog` (0..1,
 * `earth/softSand` `bogAt`) and its unboosted top speed `top` (m/s).
 * Null on firm ground, in the air, standing in armour, or stopped.
 */
export function deepSandWheelsVoice(
	d: Pick<Drive, 'vx' | 'vz' | 'boost' | 'air' | 'armour'> | null | undefined,
	bog: number,
	top: number
): DeepSandWheelsVoice | null {
	if (!d || bog <= 0 || d.air || standsArmoured(d)) return null;
	const speed = Math.hypot(d.vx, d.vz);
	const W = DEEP_SAND.wheels;
	if (speed <= W.stillSpeed) return null;
	const b = clamp(bog, 0, 1);
	const depth = b ** W.depthCurve;
	const rolling = clamp((speed - W.stillSpeed) / (W.fullSpeed - W.stillSpeed), 0, 1);
	const boost = clamp(d.boost, 0, 1);
	const u = clamp(speed / Math.max(top, 1), 0, 1);
	return {
		gain: depth * rolling * (1 + W.boostGain * boost),
		rate: W.rate.base + W.rate.speed * u * (1 - W.rate.bogDrop * b) + W.rate.boost * boost,
		cutoffHz: W.cutoffHz.shallow + (W.cutoffHz.deep - W.cutoffHz.shallow) * depth
	};
}

/**
 * Synthesises the 5 s seamless loop of tyres churning and digging in deep sand.
 * Strictly broadband granular noise in earthy mid-low and coarse grit bands
 * (no metallic modes, clicks or vocal formants, so never mistaken for an Invid;
 * rich in 250-3200 Hz so it carries on a phone speaker).
 */
export function deepSandWheelsLoop(): Float32Array {
	const { loopS, fadeS, lufs } = DEEP_SAND.wheels;
	const total = loopS + fadeS;
	const s = synth(total, 346301);

	// Uneven tyre-lug churn: incommensurate cycles so it feels heavy and slipping,
	// never like steady storm wind or a clean LFO wobble.
	const churn = (u: number): number => {
		const t = u * total;
		const lug =
			0.5 + 0.5 * Math.sin(2 * Math.PI * 4.6 * t + 0.7 * Math.sin(2 * Math.PI * 1.15 * t));
		const dig = 0.55 + 0.45 * Math.sin(2 * Math.PI * 2.1 * t + 1.3);
		const heave = 0.72 + 0.28 * Math.sin(2 * Math.PI * 0.75 * t + 0.4);
		return 0.34 + 0.66 * (0.55 * lug + 0.45 * dig) * heave;
	};

	// 1. Heavy displaced sand body + continuous buried-tyre sand bed (260-1050 Hz).
	const body: readonly Band[] = [
		[(u) => 280 + 95 * Math.sin(2 * Math.PI * 2.1 * u * total), 0.9, 1.0],
		[(u) => 610 + 170 * Math.sin(2 * Math.PI * 4.6 * u * total + 0.8), 1.0, 0.85],
		[380, 0.85, 0.36],
		[1050, 0.95, 0.3]
	];
	s.noise(0, total, body, churn);

	// 2. Coarse gritty sand throws / scoops off the spinning tread (1100-3400 Hz).
	// Precomputed grain envelope at 250 Hz (4 ms) so it renders in one pass with
	// zero frame hitch on mobile, using soft Hann-squared swells (never Crab clicks).
	const envRate = 250;
	const env = new Float32Array(Math.ceil(total * envRate));
	const scoops = 96;
	for (let i = 0; i < scoops; i++) {
		const at = (i / scoops) * (total - 0.08) + s.rnd() * 0.04;
		const len = 0.045 + s.rnd() * 0.075;
		const uMid = clamp((at + len / 2) / total, 0, 1);
		const strength = (0.35 + 0.65 * s.rnd()) * (0.45 + 0.55 * churn(uMid));
		const start = Math.max(0, Math.floor(at * envRate));
		const span = Math.max(2, Math.round(len * envRate));
		for (let k = 0; k < span && start + k < env.length; k++) {
			const w = Math.sin((Math.PI * k) / span) ** 2;
			env[start + k] = Math.min(1.8, env[start + k]! + strength * w);
		}
	}
	const scoopAt = (u: number) => env[Math.min(env.length - 1, Math.floor(u * env.length))]!;
	s.noise(
		0,
		total,
		[
			[(u) => 1650 + 520 * Math.sin(2 * Math.PI * 3.7 * u * total + 0.5), 1.15, 0.72],
			[(u) => 2850 + 620 * Math.sin(2 * Math.PI * 5.9 * u * total + 1.9), 1.35, 0.38]
		],
		scoopAt
	);

	return levelled(looped(s.pcm, fadeS), lufs, true);
}

/**
 * Whether a footfall on `surface` at deep-sand depth `bog` plays the deep-sand
 * boot sound. Firm sand (`bog === 0`), glass, indoor, metal and concrete keep
 * their own sounds; Macross City and space have `bog === 0`.
 */
export function deepSandStepAt(bog: number, surface: StepSurface): boolean {
	return bog > 0 && surface === 'grass';
}

/** Synthesises one ~0.42 s boot step in deep sand: a soft cushioned sink, then a dry drag out. */
function makeStepTake(take: number): Float32Array {
	const { seconds, lufs } = DEEP_SAND.step;
	const s = synth(seconds, 346311 + take * 1009);
	const shift = 0.92 + 0.16 * s.rnd();
	const sinkLen = 0.155 + (s.rnd() - 0.5) * 0.025;
	const dragAt = sinkLen + 0.015 + s.rnd() * 0.02;
	const dragLen = Math.max(0.16, seconds - dragAt - 0.01);

	// Phase 1: soft sink — cushioned compression thud + downward-sweeping dry crunch.
	const sinkJitter = 0.25 + 0.25 * s.rnd();
	s.noise(
		0,
		sinkLen,
		[
			[glide(290 * shift, 165 * shift), 0.9, 1.05],
			[glide(680 * shift, 380 * shift), 1.0, 0.72],
			[glide(1750 * shift, 820 * shift), 1.1, 0.82],
			[glide(3100 * shift, 1650 * shift), 1.3, 0.38]
		],
		(u) =>
			swell(0.22, 0.48)(u) *
			(0.45 + 0.55 * dies(2.0)(u)) *
			(1 + sinkJitter * Math.sin(Math.PI * (5 + take) * u) ** 2)
	);

	// Phase 2: drag out — loose sand sifting and cascading off the boot as it pulls free.
	const dragJitter = 0.22 + 0.25 * s.rnd();
	s.noise(
		dragAt,
		dragLen,
		[
			[glide(440 * shift, 720 * shift), 0.95, 0.54],
			[(u) => (1150 + 950 * Math.sin(Math.PI * u)) * shift, 1.05, 0.84],
			[glide(2400 * shift, 1450 * shift), 1.25, 0.46]
		],
		(u) =>
			0.84 * swell(0.28, 0.48)(u) * (1 + dragJitter * Math.sin(Math.PI * (6 + take * 1.3) * u) ** 2)
	);

	// Smooth 6 ms fade-in so no take opens on a click.
	const pcm = levelled(s.pcm, lufs);
	const fadeIn = Math.min(Math.round(0.006 * SYNTH_RATE), pcm.length >> 2);
	for (let i = 0; i < fadeIn; i++) pcm[i]! *= i / fadeIn;
	return pcm;
}

/** Synthesises all 4 distinct deep-sand boot-step takes. */
export function deepSandStepTakes(): readonly Float32Array[] {
	return Array.from({ length: DEEP_SAND_STEP_TAKES }, (_, take) => makeStepTake(take));
}

/** Which take played last: the next is never the same one. */
export type DeepSandStepState = number;
export const DEEP_SAND_STEP_IDLE: DeepSandStepState = -1;

/** One deep-sand boot step to play: which take (0..3), how loud and how fast. */
export interface DeepSandStepPlay {
	readonly take: number;
	readonly gain: number;
	readonly rate: number;
}

/**
 * Picks the next deep-sand boot take (never repeating back to back).
 * `landed`: landing speed (m/s down, scaled to `LANDING_FULL`) for a landing, absent for a stride.
 * `weight`: 1 for the pilot on foot, `DEEP_SAND.step.armourWeight` for Cyclone armour.
 */
export function deepSandStepPlay(
	last: DeepSandStepState,
	random: () => number,
	landed?: number,
	weight = 1
): { readonly state: DeepSandStepState; readonly play: DeepSandStepPlay } {
	const n = DEEP_SAND_STEP_TAKES;
	let take = Math.min(n - 1, Math.floor(random() * n));
	if (n > 1 && take === last) take = (take + 1 + Math.floor(random() * (n - 1))) % n;
	const heavy = landed === undefined ? 0 : clamp(landed / LANDING_FULL, 0, 1);
	const jitter = 1 + (random() * 2 - 1) * DEEP_SAND.step.jitter;
	const rateScale = weight > 1 ? 1 / (1 + (weight - 1) * 0.35) : 1;
	return {
		state: take,
		play: {
			take,
			gain: weight * (landed === undefined ? 1 : 1.25 + (LANDING_GAIN - 1.25) * heavy),
			rate:
				jitter *
				rateScale *
				(landed === undefined ? 1 : 1 - (1 - LANDING_RATE) * (0.5 + 0.5 * heavy))
		}
	};
}
