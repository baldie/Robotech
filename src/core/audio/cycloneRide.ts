/**
 * The Cyclone's ground, brake, mount and landing sounds on Earth (#3450):
 * rolling tyres on road and sand (none on grass, #4285); braking/sliding (David's existing
 * `tire_squeal_1`/`_2` on road, synthesised scrubbing slide off-road); getting
 * on and off; and landing after a drop or a wheelie coming down.
 *
 * Engine-free; src/ui/cycloneRideAudio plays what this says on the engine's
 * bus, so Sound mute, the hidden-tab suspend, tunnel acoustics and the MIA
 * hush cover every sound. Render only reacts: every one-shot answers a core
 * event on `RunStep.drive`, and the rolling loop reads the ridden Cyclone's
 * state and surface. None of these sounds trigger Invid hearing (earth/feel).
 *
 * Taste call (taste:audio): road braking reuses David's car tyre squeals
 * (#810, per his #3480 A rule); every other sound is synthesised in code and
 * every level, threshold and filter curve is a guess until he hears it in play.
 */
import { streetPavedAt, type CityLayout } from '../city/layout';
import { CYCLONE_FLAT_OUT, LAND_MIN, type Drive } from '../drive';
import { atHangar } from '../earth/alphaHangar';
import { atGarage } from '../earth/garage';
import { greenAt, landTop, sandAt } from '../earth/land';
import { tunnelAt } from '../earth/passage';
import { clamp, type Vec3 } from '../math';
import { DRIVE_CLIPS, driveGain, type DriveHeard } from './drive';

/** What the Cyclone's tyres meet on Earth. */
export type CycloneSurface = 'road' | 'grass' | 'sand';

/** The surfaces with a rolling tyre loop. David had the one on grass removed (#4285): only the engine is heard there. */
export type RollingSurface = Exclude<CycloneSurface, 'grass'>;

/** The city squeal clips reused for Cyclone braking/sliding on asphalt (#810, #3480 A). */
export const ROAD_SKID_CLIPS = ['tire_squeal_1', 'tire_squeal_2'] as const;
export type RoadSkidClip = (typeof ROAD_SKID_CLIPS)[number];

/**
 * `?cyclonesound=off` (or 0, false): `view`. Silences the Cyclone's tyre,
 * brake, mount and landing sounds; its engine (./cycloneEngine) keeps playing.
 */
export function pickCycloneSound(search: string): boolean {
	const raw = new URLSearchParams(search).get('cyclonesound')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

export const CYCLONE_RIDE = {
	/** Continuous tyre rolling loop tuning. */
	roll: {
		/** Ground speed (m/s) below which the tyres roll silently. */
		minSpeed: 0.5,
		/** Base output gains per surface (tuned to sit cleanly under the engine, as loud as the -20..-17 LUFS hum it was). */
		gain: { road: 0.24, sand: 0.22 },
		/** Playback rate standing-crawl to flat out (200 km/h). */
		rate: { low: 0.82, top: 1.5 },
		/** Speed share (0..1 of flat out) where top-end road wind begins to swell in. */
		windFrom: 0.42,
		/** Crossfade time constants (s): between surfaces, and fading to silence. */
		surfaceGlideS: 0.14,
		stopGlideS: 0.08,
		/** Length of each seamless synthesised loop buffer (s): >= 5 s per #3450. */
		loopS: 5.5
	},
	/** Braking or sliding thresholds and cooldowns. */
	skid: {
		/** Braking from faster than this (m/s) triggers a road squeal or off-road scrub. */
		brakeSpeed: 9,
		/** Lateral slide faster than this (m/s) triggers a skid (lower than cars' 3: Cyclone grip is 12). */
		slideSpeed: 2.0,
		/** Target loudness (LUFS) for David's road tyre squeals on the bike. */
		roadLufs: -25,
		/** Slightly higher pitch for lighter motorcycle tyres. */
		roadRate: 1.12,
		/** Short squeal duration (s), trimmed with a clean fade-out. */
		roadDurationS: 1.0,
		/** Off-road scrubbing slide gain and duration (s). */
		dirtGain: 0.28,
		dirtDurationS: 1.0,
		/** Cooldown (s) before another skid fires while held. */
		gapS: 1.1
	},
	/** Mount and dismount one-shot levels and lengths (s). */
	mount: {
		onGain: 0.26,
		offGain: 0.24,
		durationS: 0.6
	},
	/** Drop and wheelie landing levels, thresholds and cooldown. */
	land: {
		minSpeed: LAND_MIN,
		fullSpeed: 12,
		wheelieHard: 0.45,
		gainMin: 0.18,
		gainMax: 0.38,
		durationS: 0.5,
		gapS: 0.22
	}
} as const;

/** Height (m) over the land above which the bike is on a roof/elevated hard surface. */
const OVER_LAND = 0.5;

/**
 * Which ground surface the Cyclone's tyres meet at `at` on Earth:
 * - `'road'` on streets, in the mesa tunnel, on the garages' and the hangar's concrete, on roofs, and
 *   on bare broken concrete/rubble in the ruins ring;
 * - `'sand'` in the desert ring and on dunes;
 * - `'grass'` on the overgrown green yards and lawns in and around town.
 */
export function cycloneSurface(
	layout: Pick<CityLayout, 'streets' | 'land' | 'garages' | 'hangar'> | null | undefined,
	at: Vec3
): CycloneSurface {
	if (!layout?.land) return 'road';
	if (at.y <= OVER_LAND) {
		let onDirt = false;
		for (const s of layout.streets) {
			const [along, across] = s.axis === 'x' ? [at.x, at.z] : [at.z, at.x];
			if (Math.abs(across - s.at) < s.width / 2 && along > s.from && along < s.to) {
				if (streetPavedAt(s, along)) return 'road';
				onDirt = true;
			}
		}
		if (onDirt) return 'sand';
	}
	if (tunnelAt(at.x, at.z) !== null) return 'road';
	if (atGarage(layout.garages, at.x, at.z, 0) || atHangar(layout.hangar, at.x, at.z)) return 'road';
	const top = landTop(layout, at.x, at.z);
	if (at.y > top + OVER_LAND) return 'road';
	const sand = sandAt(at.x, at.z);
	if (sand > 0.5 || (sand > 0.25 && top > 0)) return 'sand';
	if (greenAt(at.x, at.z) > 0.5 && top === 0) return 'grass';
	return 'road';
}

/** What the rolling tyre loop wants this frame. Null when silent. */
export interface CycloneRoll {
	readonly surface: RollingSurface;
	/** Ground speed as a share of flat-out (0..1). */
	readonly speed: number;
	/** High-speed wind rush share (0..1), strongest on road at top speed. */
	readonly wind: number;
	/** Linear gain for the active surface's rolling loop. */
	readonly gain: number;
	/** Playback rate for the active surface's rolling loop. */
	readonly rate: number;
}

/**
 * The Cyclone's rolling tyre sound this frame. Null when not riding a Cyclone,
 * airborne, folded into armour, on grass (#4285), or nearly stopped.
 */
export function cycloneRoll(
	d:
		| (Pick<Drive, 'vx' | 'vz' | 'air' | 'armour'> & { readonly cls: Drive['cls'] })
		| null
		| undefined,
	surface: CycloneSurface,
	flatOut = CYCLONE_FLAT_OUT
): CycloneRoll | null {
	if (!d || d.cls !== 'cyclone' || d.air || surface === 'grass') return null;
	// Once folding into armour, its wheels are leaving the ground; while braking to start (k === 0) they still roll.
	if (d.armour && d.armour.k >= 0.25) return null;
	const { minSpeed, gain, rate, windFrom } = CYCLONE_RIDE.roll;
	const v = Math.hypot(d.vx, d.vz);
	if (v < minSpeed) return null;
	const speed = clamp((v - minSpeed) / Math.max(flatOut - minSpeed, 1), 0, 1);
	const windRaw = clamp((speed - windFrom) / (1 - windFrom), 0, 1) ** 1.5;
	return {
		surface,
		speed,
		wind: surface === 'road' ? windRaw : windRaw * 0.45,
		gain: gain[surface] * (0.28 + 0.72 * Math.sqrt(speed)),
		rate: rate.low + (rate.top - rate.low) * speed
	};
}

/** Last take index played per cue kind, so no multi-take sound repeats back to back. */
export interface CycloneTakeState {
	readonly skidRoad?: number;
	readonly skidDirt?: number;
	readonly getOn?: number;
	readonly getOff?: number;
	readonly land?: number;
}

export const CYCLONE_TAKES_IDLE: CycloneTakeState = {};

/**
 * Deterministic non-repeating take picker (`pick` seeds the first take from
 * the sim clock, never Math.random; later plays take turns cleanly in order).
 * Guaranteed never to return `last` when `count > 1` and to visit every take.
 */
export function nextTake(last: number | undefined, count: number, pick: number): number {
	if (count <= 1) return 0;
	if (last === undefined || last < 0 || last >= count) return ((pick % count) + count) % count;
	return (last + 1) % count;
}

/** One-shot cue emitted by a Cyclone drive step. */
export type CycloneRideCue =
	| {
			readonly kind: 'skidRoad';
			readonly clip: RoadSkidClip;
			readonly take: 0 | 1;
			readonly gain: number;
			readonly rate: number;
			readonly durationS: number;
	  }
	| {
			readonly kind: 'skidDirt';
			readonly surface: 'grass' | 'sand';
			readonly take: 0 | 1;
			readonly gain: number;
			readonly durationS: number;
	  }
	| {
			readonly kind: 'getOn';
			readonly take: 0 | 1;
			readonly gain: number;
	  }
	| {
			readonly kind: 'getOff';
			readonly take: 0 | 1;
			readonly gain: number;
	  }
	| {
			readonly kind: 'land';
			readonly surface: CycloneSurface;
			readonly take: 0 | 1 | 2;
			readonly gain: number;
			readonly hard: number;
	  };

/**
 * The Cyclone one-shots for one step's `drive` event. Only reacts to bike
 * events (city cars return nothing). `pick` is the run's step count (sim clock).
 */
export function cycloneRideCues(
	heard: DriveHeard,
	surface: CycloneSurface,
	takes: CycloneTakeState,
	pick: number,
	{ skidding = false, landedRecently = false } = {}
): {
	readonly cues: CycloneRideCue[];
	readonly takes: CycloneTakeState;
	readonly skid: boolean;
	readonly land: boolean;
} {
	const cues: CycloneRideCue[] = [];
	let next = takes;
	let skid = false;
	let land = false;

	if (heard.in?.bike) {
		const take = nextTake(next.getOn, 2, pick) as 0 | 1;
		next = { ...next, getOn: take };
		cues.push({ kind: 'getOn', take, gain: CYCLONE_RIDE.mount.onGain });
	}
	if (heard.out && heard.bike && !heard.thrown) {
		const take = nextTake(next.getOff, 2, pick) as 0 | 1;
		next = { ...next, getOff: take };
		cues.push({ kind: 'getOff', take, gain: CYCLONE_RIDE.mount.offGain });
	}

	const s = heard.step;
	if (s && heard.bike) {
		const { brakeSpeed, slideSpeed, roadLufs, roadRate, roadDurationS, dirtGain, dirtDurationS } =
			CYCLONE_RIDE.skid;
		// Armour boot-skid (#3372) keeps its own metal scrape in driveAudio, not tyre skid.
		if (!skidding && !s.skid && ((s.brake ?? 0) > brakeSpeed || s.slide > slideSpeed)) {
			if (surface === 'road') {
				const take = nextTake(next.skidRoad, ROAD_SKID_CLIPS.length, pick) as 0 | 1;
				const clip = ROAD_SKID_CLIPS[take];
				next = { ...next, skidRoad: take };
				cues.push({
					kind: 'skidRoad',
					clip,
					take,
					gain: driveGain(roadLufs, DRIVE_CLIPS[clip].lufs),
					rate: roadRate,
					durationS: roadDurationS
				});
			} else {
				const take = nextTake(next.skidDirt, 2, pick) as 0 | 1;
				next = { ...next, skidDirt: take };
				cues.push({
					kind: 'skidDirt',
					surface,
					take,
					gain: dirtGain,
					durationS: dirtDurationS
				});
			}
			skid = true;
		}

		const L = CYCLONE_RIDE.land;
		const drop = (s.landed ?? 0) >= L.minSpeed;
		if (!landedRecently && (drop || s.wheelieDown)) {
			const hard = drop
				? clamp((s.landed! - L.minSpeed) / (L.fullSpeed - L.minSpeed), 0.3, 1)
				: L.wheelieHard;
			const take = nextTake(next.land, 3, pick) as 0 | 1 | 2;
			next = { ...next, land: take };
			cues.push({
				kind: 'land',
				surface,
				take,
				gain: L.gainMin + (L.gainMax - L.gainMin) * hard,
				hard
			});
			land = true;
		}
	}

	return { cues, takes: next, skid, land };
}
