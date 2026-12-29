/**
 * The Cyclone armour's own sounds on Earth (#3448): steps, landings, taking a
 * blow, and skidding on road vs grass/sand (#3372, behind Options > Experimental
 * > Skid into armour). Built from David's existing city recordings (every file
 * already in CREDITS.md) so the armour sounds like a person in a powered suit,
 * never a 14 m Veritech or Invid, never a force shield, and never a car fender
 * scraping on grass or sand.
 *
 * Engine-free; src/ui/armourAudio.ts plays what this says on the engine's bus
 * (`bus.out`, straight to master so Sound mute, MIA hush, world cover and the
 * hidden-tab suspend cover it while keeping the player's own suit crisp indoors).
 * Render only reads core's events and changes no rules.
 *
 * Taste call (taste:audio): the recordings are David's; the levels, pitch
 * shifts, layered plate ring, servo accent and dirt spray are guesses, not yet
 * heard by him (Taste.md).
 */
import type { CityLayout } from '../city/layout';
import { groundSurface } from '../city/surface';
import type { Vec3 } from '../math';
import { CITY_CLIPS, cityGain, type CityClip } from './city';
import { DRIVE_CLIPS, driveGain, type DriveClip, type DriveHeard } from './drive';
import { filmGain, type FilmClip } from './film';
import { STEP_CLIPS, STEP_SLICES, stepGain, type StepClip } from './steps';

/** What the armour's boots meet for steps and landings: hard ground or soft (grass/sand). */
export type ArmourGround = 'hard' | 'soft';

/** What the armour's boots skid across (#3372): a paved street or off the road (grass/sand). */
export type ArmourSkidSurface = 'road' | 'dirt';

/** Every existing city clip this module reuses (all already in CREDITS.md). */
export type ArmourClip =
	| Extract<StepClip, 'footsteps_metal' | 'footsteps_grass'>
	| Extract<FilmClip, 'mech_gun_movement'>
	| Extract<CityClip, 'car_damage_1' | 'car_damage_2' | 'small_generic_damage'>
	| Extract<DriveClip, 'car_scrape_1' | 'car_scrape_2'>;

export const ARMOUR_CLIPS: readonly ArmourClip[] = [
	'footsteps_metal',
	'footsteps_grass',
	'mech_gun_movement',
	'car_damage_1',
	'car_damage_2',
	'small_generic_damage',
	'car_scrape_1',
	'car_scrape_2'
] as const;

/**
 * Slices of David's `mech_gun_movement` (active 0.10–0.93 s) used for light
 * suit servos on steps and knee absorption on landings: 4 distinct takes for
 * steps, 2 longer ones for landings.
 */
const SERVO_STEP_STARTS = [0.1, 0.26, 0.42, 0.58] as const;
const SERVO_LAND_STARTS = [0.12, 0.4] as const;

/**
 * Pairs of distinct `footsteps_metal` slice indices for landings ("both boots
 * at once"): 2 takes (4 distinct boot strikes), never repeating back to back.
 */
const LAND_BOOT_PAIRS = [
	[0, 5],
	[8, 13]
] as const;

/**
 * Three distinct impact takes when a claw or shot hits the armour: existing
 * metallic knocks pitched tighter for suit plate (not a whole car), each paired
 * with its own brief plate-ring partial pair (Hz, phone-speaker friendly and
 * well clear of the Cyclone's 294–587 Hz Glass hum).
 */
const BLOW_TAKES = [
	{ clip: 'car_damage_1' as const, rate: 1.24, ringHz: [740, 1590] as const },
	{ clip: 'car_damage_2' as const, rate: 1.18, ringHz: [690, 1490] as const },
	{ clip: 'small_generic_damage' as const, rate: 1.08, ringHz: [810, 1720] as const }
] as const;

/** Two road-skid takes: existing metal scrapes pitched up and high-passed for boot soles. */
const SKID_ROAD_TAKES = [
	{ clip: 'car_scrape_1' as const, rate: 1.15, durationS: 0.72, sparkSeed: 34481 },
	{ clip: 'car_scrape_2' as const, rate: 1.18, durationS: 0.8, sparkSeed: 34482 }
] as const;

/** Two off-road dirt/grass skid takes: stretches of `footsteps_grass` + granular spray bands. */
const SKID_DIRT_TAKES = [
	{
		offset: 0.15,
		rate: 1.12,
		durationS: 0.8,
		spraySeed: 34483,
		bands: [
			{ hz: 920, toHz: 660, q: 0.9, gain: 0.2 },
			{ hz: 2650, toHz: 1850, q: 1.2, gain: 0.14 }
		] as const
	},
	{
		offset: 1.25,
		rate: 0.96,
		durationS: 0.8,
		spraySeed: 34484,
		bands: [
			{ hz: 820, toHz: 590, q: 0.9, gain: 0.2 },
			{ hz: 2900, toHz: 2050, q: 1.2, gain: 0.14 }
		] as const
	}
] as const;

/** Guesses (taste:audio; Taste.md), not yet heard by David. */
export const ARMOUR_SOUND = {
	/** Speed (m/s) at which a landing sounds at its hardest (matches core/drive/armour `ARMOUR.legs.landFull`). */
	landFull: 28,
	/** Speed (m/s) at which a skid sounds at full level. */
	skidFull: 30,
	/** Step levels (LUFS): heavier than the bare pilot (-31), well under a 14 m Battloid (-21). */
	step: {
		hardLufs: -26,
		softBootLufs: -32,
		softGrassLufs: -31,
		servoLufs: -35,
		hardRate: 0.86,
		softRate: 0.8,
		grassRate: 0.86,
		softLowpassHz: 2200,
		servoRate: 1.7,
		servoDurationS: 0.13,
		servoHighpassHz: 900,
		jitter: 0.05
	},
	/** Landing ("both boots at once, knees taking it"): ~0.5 s. */
	land: {
		hardLufs: -21,
		softBootLufs: -27,
		softGrassLufs: -26,
		kneeLufs: -28,
		/** Minimum scale on the lightest hop so it still reads as both boots. */
		minScale: 0.55,
		/** Seconds between the two boots hitting. */
		staggerS: 0.026,
		/** Base boot playback rate and extra drop at hardest landing. */
		rateBase: 0.74,
		rateDrop: 0.12,
		kneeRateBase: 1.25,
		kneeRateDrop: 0.15,
		kneeDurationS: 0.24,
		kneeDelayS: 0.03,
		kneeHighpassHz: 600,
		thump: { fromHz: 115, toHz: 52, durationS: 0.16, peakGain: 0.18 },
		jitter: 0.04
	},
	/** Taking a blow ("a hard knock on plate that rings briefly"): ~0.4 s. */
	blow: {
		lufs: -20,
		holdS: 0.14,
		fadeS: 0.24,
		ringGain: 0.11,
		ringDurationS: 0.34,
		/** Seconds a blow holds off another so rapid bursts don't stack into clipping. */
		gapS: 0.1,
		jitter: 0.04
	},
	/** Skidding (#3372): ~0.8 s takes, re-triggered while the slide continues. */
	skid: {
		roadLufs: -23,
		roadHighpassHz: 480,
		dirtGrassLufs: -28,
		sparks: { hz: 4400, q: 1.6, gain: 0.08 },
		/** Seconds before the next alternating take starts while still skidding. */
		gapS: 0.65,
		/** Minimum level share at low skid speed. */
		minScale: 0.65,
		/** Fade-out (s) when the skid ends, lifts off, or switches surface. */
		stopFadeS: 0.08,
		switchFadeS: 0.06
	}
} as const;

/** One clip slice to play. */
export interface ArmourClipPlay {
	readonly clip: ArmourClip;
	readonly offset: number;
	readonly duration: number;
	readonly gain: number;
	readonly rate: number;
	readonly delayS?: number;
	readonly holdS?: number;
	readonly fadeS?: number;
	readonly lowpassHz?: number;
	readonly highpassHz?: number;
}

/** Synthesised body thump on landing (knees absorbing impact). */
export interface ArmourThumpPlay {
	readonly fromHz: number;
	readonly toHz: number;
	readonly durationS: number;
	readonly gain: number;
}

/** Synthesised brief metallic ring on a blow to the plate. */
export interface ArmourRingPlay {
	readonly hz: readonly [number, number];
	readonly durationS: number;
	readonly gain: number;
}

/** Synthesised filtered noise accent (sparks on road, or granular dirt spray off-road). */
export interface ArmourNoisePlay {
	readonly seed: number;
	readonly durationS: number;
	readonly bands: readonly {
		readonly hz: number;
		readonly toHz?: number;
		readonly q: number;
		readonly gain: number;
	}[];
	/** Whether the noise is sparse crackle impulses (sparks) vs dense granular spray (dirt). */
	readonly sparse?: true;
}

export interface ArmourStepPlay {
	readonly boot: ArmourClipPlay;
	readonly grass?: ArmourClipPlay;
	readonly servo: ArmourClipPlay;
}

export interface ArmourLandPlay {
	readonly boots: readonly [ArmourClipPlay, ArmourClipPlay];
	readonly grass?: ArmourClipPlay;
	readonly knee: ArmourClipPlay;
	readonly thump: ArmourThumpPlay;
}

export interface ArmourBlowPlay {
	readonly impact: ArmourClipPlay;
	readonly ring: ArmourRingPlay;
}

export interface ArmourSkidPlay {
	readonly surface: ArmourSkidSurface;
	readonly take: number;
	readonly durationS: number;
	readonly gapS: number;
	readonly clip: ArmourClipPlay;
	readonly noise: ArmourNoisePlay;
}

/** Last take index played for each sound, so no multi-take sound repeats back to back. */
export interface ArmourAudioState {
	readonly lastStep: number;
	readonly lastGrass: number;
	readonly lastServo: number;
	readonly lastLand: number;
	readonly lastBlow: number;
	readonly lastSkidRoad: number;
	readonly lastSkidDirt: number;
}

export const ARMOUR_AUDIO_IDLE: ArmourAudioState = {
	lastStep: -1,
	lastGrass: -1,
	lastServo: -1,
	lastLand: -1,
	lastBlow: -1,
	lastSkidRoad: -1,
	lastSkidDirt: -1
};

/** Picks an index in `0..n-1` that is never `last` when `n > 1`. */
function pickOther(n: number, last: number, random: () => number): number {
	let turn = Math.min(n - 1, Math.floor(Math.max(0, Math.min(0.999999, random())) * n));
	if (n > 1 && turn === last) turn = (turn + 1 + Math.floor(random() * (n - 1))) % n;
	return turn;
}

const jitterOf = (amount: number, random: () => number) => 1 + (random() * 2 - 1) * amount;

/** What ground the armour's boots meet at `at`: soft on grass/sand, hard on streets/concrete/roofs. */
export function armourGround(layout: CityLayout, at: Vec3): ArmourGround {
	return groundSurface(layout, at) === 'grass' ? 'soft' : 'hard';
}

/**
 * What the armour's boots skid across at `at` (#3372): `'road'` on a paved
 * street (matching dustView's `paved` / `onStreet` and carRams's sparks),
 * `'dirt'` off the road (grass and sand).
 */
export function armourSkidSurface(
	layout: Pick<CityLayout, 'streets'>,
	{ x, z }: Vec3
): ArmourSkidSurface {
	const paved = layout.streets.some((s) => {
		const [along, across] = s.axis === 'x' ? [x, z] : [z, x];
		return Math.abs(across - s.at) < s.width / 2 && along > s.from && along < s.to;
	});
	return paved ? 'road' : 'dirt';
}

/** Extracts the active skid scrape from a step's `drive` event, or null if not skidding on the ground. */
export function skidHeard(
	heard: DriveHeard | undefined
): { readonly at: Vec3; readonly speed: number } | null {
	const s = heard?.step;
	if (!s?.skid || !s.scrape) return null;
	return { at: s.scrape.at, speed: s.scrape.speed };
}

/** Plans one step in Cyclone armour: armoured metal boot + light suit servo (+ grass cushion on soft ground). */
export function armourStepPlay(
	state: ArmourAudioState,
	ground: ArmourGround,
	random: () => number
): { readonly state: ArmourAudioState; readonly play: ArmourStepPlay } {
	const metal = STEP_SLICES.metal;
	const stepIdx = pickOther(metal.starts.length, state.lastStep, random);
	const servoIdx = pickOther(SERVO_STEP_STARTS.length, state.lastServo, random);
	const S = ARMOUR_SOUND.step;
	const soft = ground === 'soft';

	const boot: ArmourClipPlay = {
		clip: 'footsteps_metal',
		offset: metal.starts[stepIdx]!,
		duration: metal.length,
		gain: stepGain('footsteps_metal', soft ? S.softBootLufs : S.hardLufs),
		rate: (soft ? S.softRate : S.hardRate) * jitterOf(S.jitter, random),
		...(soft ? { lowpassHz: S.softLowpassHz } : {})
	};

	let lastGrass = state.lastGrass;
	let grass: ArmourClipPlay | undefined;
	if (soft) {
		const g = STEP_SLICES.grass;
		lastGrass = pickOther(g.starts.length, state.lastGrass, random);
		grass = {
			clip: 'footsteps_grass',
			offset: g.starts[lastGrass]!,
			duration: g.length,
			gain: stepGain('footsteps_grass', S.softGrassLufs),
			rate: S.grassRate * jitterOf(S.jitter, random)
		};
	}

	const servo: ArmourClipPlay = {
		clip: 'mech_gun_movement',
		offset: SERVO_STEP_STARTS[servoIdx]!,
		duration: S.servoDurationS,
		gain: filmGain('mech_gun_movement', S.servoLufs),
		rate: S.servoRate * jitterOf(S.jitter, random),
		highpassHz: S.servoHighpassHz
	};

	return {
		state: { ...state, lastStep: stepIdx, lastGrass, lastServo: servoIdx },
		play: { boot, ...(grass ? { grass } : {}), servo }
	};
}

/** Plans a landing in Cyclone armour: both boots hitting closely together, knees absorbing the drop. */
export function armourLandPlay(
	state: ArmourAudioState,
	landed: number,
	ground: ArmourGround,
	random: () => number
): { readonly state: ArmourAudioState; readonly play: ArmourLandPlay } {
	const L = ARMOUR_SOUND.land;
	const hard = Math.min(1, Math.max(0, landed / ARMOUR_SOUND.landFull));
	const scale = L.minScale + (1 - L.minScale) * hard;
	const soft = ground === 'soft';

	const landIdx = pickOther(LAND_BOOT_PAIRS.length, state.lastLand, random);
	const [leftIdx, rightIdx] = LAND_BOOT_PAIRS[landIdx]!;
	const metal = STEP_SLICES.metal;
	const baseRate = (L.rateBase - L.rateDrop * hard) * jitterOf(L.jitter, random);
	const bootGain = stepGain('footsteps_metal', soft ? L.softBootLufs : L.hardLufs) * scale;

	const leftBoot: ArmourClipPlay = {
		clip: 'footsteps_metal',
		offset: metal.starts[leftIdx]!,
		duration: metal.length,
		gain: bootGain,
		rate: baseRate,
		delayS: 0,
		...(soft ? { lowpassHz: ARMOUR_SOUND.step.softLowpassHz } : {})
	};
	const rightBoot: ArmourClipPlay = {
		clip: 'footsteps_metal',
		offset: metal.starts[rightIdx]!,
		duration: metal.length,
		gain: bootGain * 0.9,
		rate: baseRate * 0.96,
		delayS: L.staggerS,
		...(soft ? { lowpassHz: ARMOUR_SOUND.step.softLowpassHz } : {})
	};

	let lastGrass = state.lastGrass;
	let grass: ArmourClipPlay | undefined;
	if (soft) {
		const g = STEP_SLICES.grass;
		lastGrass = pickOther(g.starts.length, state.lastGrass, random);
		grass = {
			clip: 'footsteps_grass',
			offset: g.starts[lastGrass]!,
			duration: g.length,
			gain: stepGain('footsteps_grass', L.softGrassLufs) * scale,
			rate: 0.78 * jitterOf(L.jitter, random)
		};
	}

	const knee: ArmourClipPlay = {
		clip: 'mech_gun_movement',
		offset: SERVO_LAND_STARTS[landIdx]!,
		duration: L.kneeDurationS,
		gain: filmGain('mech_gun_movement', L.kneeLufs) * scale,
		rate: (L.kneeRateBase - L.kneeRateDrop * hard) * jitterOf(L.jitter, random),
		delayS: L.kneeDelayS,
		highpassHz: L.kneeHighpassHz
	};

	const thump: ArmourThumpPlay = {
		fromHz: L.thump.fromHz,
		toHz: L.thump.toHz,
		durationS: L.thump.durationS,
		gain: L.thump.peakGain * scale
	};

	return {
		state: { ...state, lastLand: landIdx, lastGrass },
		play: { boots: [leftBoot, rightBoot], ...(grass ? { grass } : {}), knee, thump }
	};
}

/** Plans taking a blow in Cyclone armour: a hard knock on metal plate that rings briefly (~0.4 s). */
export function armourBlowPlay(
	state: ArmourAudioState,
	random: () => number
): { readonly state: ArmourAudioState; readonly play: ArmourBlowPlay } {
	const B = ARMOUR_SOUND.blow;
	const blowIdx = pickOther(BLOW_TAKES.length, state.lastBlow, random);
	const take = BLOW_TAKES[blowIdx]!;
	const jitter = jitterOf(B.jitter, random);

	const impact: ArmourClipPlay = {
		clip: take.clip,
		offset: 0,
		duration: Math.min(CITY_CLIPS[take.clip].seconds, (B.holdS + B.fadeS) * take.rate * jitter),
		gain: cityGain(take.clip, B.lufs),
		rate: take.rate * jitter,
		holdS: B.holdS,
		fadeS: B.fadeS
	};

	const ring: ArmourRingPlay = {
		hz: [take.ringHz[0] * jitter, take.ringHz[1] * jitter],
		durationS: B.ringDurationS,
		gain: B.ringGain
	};

	return {
		state: { ...state, lastBlow: blowIdx },
		play: { impact, ring }
	};
}

/** Whether a blow at `now` (context seconds) sounds, given the `last` blow time (null: none yet). */
export function armourBlowDue(last: number | null, now: number): boolean {
	if (last === null) return true;
	const since = now - last;
	return !(since >= 0 && since < ARMOUR_SOUND.blow.gapS - 1e-9);
}

/**
 * Plans one take of a Cyclone armour boot skid (#3372): metal soles + sparks on
 * a road, or a long spray of dirt/grass off the road.
 */
export function armourSkidPlay(
	state: ArmourAudioState,
	surface: ArmourSkidSurface,
	speed: number,
	random: () => number
): { readonly state: ArmourAudioState; readonly play: ArmourSkidPlay } {
	const K = ARMOUR_SOUND.skid;
	const u = Math.min(1, Math.max(0, speed / ARMOUR_SOUND.skidFull));
	const scale = K.minScale + (1 - K.minScale) * u;

	if (surface === 'road') {
		const idx = pickOther(SKID_ROAD_TAKES.length, state.lastSkidRoad, random);
		const take = SKID_ROAD_TAKES[idx]!;
		const clip: ArmourClipPlay = {
			clip: take.clip,
			offset: 0,
			duration: Math.min(DRIVE_CLIPS[take.clip].seconds, take.durationS * take.rate),
			gain: driveGain(K.roadLufs, DRIVE_CLIPS[take.clip].lufs) * scale,
			rate: take.rate,
			highpassHz: K.roadHighpassHz
		};
		const noise: ArmourNoisePlay = {
			seed: take.sparkSeed,
			durationS: take.durationS,
			bands: [{ hz: K.sparks.hz, q: K.sparks.q, gain: K.sparks.gain * scale }],
			sparse: true
		};
		return {
			state: { ...state, lastSkidRoad: idx },
			play: {
				surface,
				take: idx,
				durationS: take.durationS,
				gapS: K.gapS,
				clip,
				noise
			}
		};
	}

	const idx = pickOther(SKID_DIRT_TAKES.length, state.lastSkidDirt, random);
	const take = SKID_DIRT_TAKES[idx]!;
	const clip: ArmourClipPlay = {
		clip: 'footsteps_grass',
		offset: take.offset,
		duration: Math.min(
			STEP_CLIPS.footsteps_grass.seconds - take.offset,
			take.durationS * take.rate
		),
		gain: stepGain('footsteps_grass', K.dirtGrassLufs) * scale,
		rate: take.rate
	};
	const noise: ArmourNoisePlay = {
		seed: take.spraySeed,
		durationS: take.durationS,
		bands: take.bands.map((b) => ({
			hz: b.hz,
			toHz: b.toHz,
			q: b.q,
			gain: b.gain * scale
		}))
	};
	return {
		state: { ...state, lastSkidDirt: idx },
		play: {
			surface,
			take: idx,
			durationS: take.durationS,
			gapS: K.gapS,
			clip,
			noise
		}
	};
}

/**
 * The kill switch, `view`: `?armoursfx=off` silences the Cyclone armour's
 * own steps, landings, blows and skids on Earth.
 */
export function pickArmourSound(search: string): boolean {
	const raw = new URLSearchParams(search).get('armoursfx')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}
