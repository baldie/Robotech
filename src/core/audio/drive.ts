/**
 * The sound of a driven car (#810): David's own car sounds (ElevenLabs, his
 * 2026-12-12 files), which one plays for what the car did and how loud.
 * Engine-free; src/ui/driveAudio plays what this says on the engine's bus, so
 * the Sound mute, the hidden-tab suspend and the MIA hush cover every one.
 *
 * Render only reacts (CLAUDE.md "Loop features"): every one-shot answers one
 * core event in the step's `drive` (got in, got out, pulled away, braked hard,
 * slid, bumped, was hit, died). The idle loop follows the driven car's speed,
 * as the trams' loop follows a train's (core/audio/tram).
 *
 * Taste call (taste:audio): the sounds are David's; the levels, thresholds
 * and pitch range are guesses, not yet heard by him.
 */
import type { CarClass, DriveEvent } from '../drive';

/**
 * The clips as supplied, measured with ffmpeg's ebur128 over the whole file:
 * integrated loudness (LUFS) and length (s). All 48 kHz stereo. Each is
 * encoded DRIVE_HEADROOM_DB down (several reach full scale, and the codecs
 * overshoot), and `driveGain` gives it back.
 */
export const DRIVE_HEADROOM_DB = 4;
export const DRIVE_CLIPS = {
	car_door_slam: { lufs: -17.1, seconds: 0.6 },
	car_ignition_1: { lufs: -30.2, seconds: 2 },
	car_ignition_2: { lufs: -8.8, seconds: 2 },
	car_ignition_3: { lufs: -19.6, seconds: 3 },
	car_ignition_fail_1: { lufs: -14.6, seconds: 2 },
	car_ignition_fail_2: { lufs: -22.2, seconds: 3 },
	car_accelerate_1: { lufs: -9.2, seconds: 2 },
	car_accelerate_2: { lufs: -20.1, seconds: 2 },
	car_engine_sputtering_1: { lufs: -15.5, seconds: 3 },
	car_engine_sputtering_2: { lufs: -15.1, seconds: 3 },
	car_scrape_1: { lufs: -15.4, seconds: 1.6 },
	car_scrape_2: { lufs: -14.5, seconds: 2 },
	tire_squeal_1: { lufs: -11.8, seconds: 2 },
	tire_squeal_2: { lufs: -5.5, seconds: 2.56 }
} as const;
export type DriveClip = keyof typeof DRIVE_CLIPS;
export const DRIVE_CLIP_NAMES = Object.keys(DRIVE_CLIPS) as DriveClip[];

/**
 * The idle loops (tools/audio/sfx-loops SFX_LOOPS): the cars' and, slower and
 * heavier, the van's. Loudness as supplied, before DRIVE_HEADROOM_DB.
 */
export const IDLE_CLIPS = {
	car_idling_loop: { master: 'car_idling', lufs: -32.1 },
	truck_idling_loop: { master: 'truck_idling', lufs: -21.2 }
} as const;
export type IdleClip = keyof typeof IDLE_CLIPS;
export const IDLE_CLIP_NAMES = Object.keys(IDLE_CLIPS) as IdleClip[];

export const DRIVE_SOUND = {
	/** Where each use lands at the ear (LUFS): the pilot sits in the car, so nothing falls off. */
	lufs: {
		door: -20,
		ignition: -21,
		fail: -21,
		rev: -21,
		sputter: -19,
		scrape: -22,
		squeal: -24,
		idle: -27
	},
	/** The idle loop's rate standing and at the car's top speed: it climbs as the car speeds up. */
	rate: { still: 1, top: 1.6 },
	/** ...and its level, as a share of `lufs.idle`'s gain, standing and at the top. */
	level: { still: 0.8, top: 1.5 },
	/**
	 * In the red (#1393): flooring it on the sprint input pushes the loop past
	 * its top, this much more rate and level at full boost, on top of the speed's
	 * climb (the speed read against the car's own top, so it reaches 1 there):
	 * higher, harder, louder. A guess (taste:audio).
	 */
	boost: { rate: 0.45, level: 0.6 },
	/** Seconds the idle's level and pitch glide over. */
	glideS: 0.1,
	/** The ignition follows the door this long after it (s): in, door shut, key turned. */
	keyS: 0.35,
	/** Braking from faster than this (m/s) squeals. */
	brakeSqueal: 9,
	/** Sliding sideways faster than this (m/s) squeals. */
	slideSqueal: 3,
	/** Seconds a squeal holds off another, and a scrape another scrape. */
	squealGapS: 1.2,
	scrapeGapS: 0.8,
	/** A bump into a wall harder than this (m/s) scrapes; a crash (DriveTuning.crash) also crunches. */
	scrape: 1.5
} as const;

/** The linear gain that lands a clip measured at `clipLufs` (as supplied) at `lufs`, its headroom given back. */
export function driveGain(lufs: number, clipLufs: number): number {
	return 10 ** ((lufs - clipLufs + DRIVE_HEADROOM_DB) / 20);
}

/** One sound to play: its clip, its gain, and how long after now (s). */
export interface DriveCue {
	readonly clip: DriveClip;
	readonly gain: number;
	readonly delayS: number;
}

/** What one step's `drive` asks of the ear (core/run RunStep `drive`). */
export interface DriveHeard {
	/** Got in (#1333): from the passenger's seat no key is turned, so no ignition, nor its failing. */
	readonly in?: {
		readonly runs: boolean;
		readonly seat?: 'driver' | 'passenger';
		readonly bike?: true;
	};
	readonly out?: true;
	/** Thrown off on a wheelie wipeout (#3378): not a voluntary dismount. */
	readonly thrown?: true;
	/**
	 * It is a bike's (#2894): no door shuts, its tyres are its own (#3450, ./cycloneRide), its brake slide's (#3587) too, and
	 * its engine is a hum of its own (#2904, ./cycloneHum), with no key, revs or sputter of a car's.
	 */
	readonly bike?: true;
	readonly step?: DriveEvent;
	readonly hit?: true;
}

/** Which of `n` takes plays: `pick` is any whole number (the run's clock steps), so it never repeats in step. */
function take<T>(of: readonly T[], pick: number): T {
	return of[((pick % of.length) + of.length) % of.length]!;
}

function cue(clip: DriveClip, lufs: number, delayS = 0): DriveCue {
	return { clip, gain: driveGain(lufs, DRIVE_CLIPS[clip].lufs), delayS };
}

/**
 * The one-shots for one step's drive event. `pick` chooses among the takes
 * (the run's step count: the sim clock, never Math.random); `squealing` and
 * `scraping` say whether one is still inside its gap, so a held slide is one
 * squeal and a long scrape one scrape. The car's damage crunch on a crash or
 * a hit is the city's (`crunch`), played by the caller.
 */
export function driveCues(
	heard: DriveHeard,
	pick: number,
	{ squealing = false, scraping = false, crash = 9 } = {}
): { cues: DriveCue[]; crunch: boolean; squeal: boolean; scrape: boolean } {
	const L = DRIVE_SOUND.lufs;
	const cues: DriveCue[] = [];
	if (heard.in) {
		if (!heard.in.bike) cues.push(cue('car_door_slam', L.door));
		if (heard.in.seat !== 'passenger' && !heard.in.bike)
			cues.push(
				heard.in.runs
					? cue(
							take(['car_ignition_1', 'car_ignition_2', 'car_ignition_3'] as const, pick),
							L.ignition,
							DRIVE_SOUND.keyS
						)
					: cue(
							take(['car_ignition_fail_1', 'car_ignition_fail_2'] as const, pick),
							L.fail,
							DRIVE_SOUND.keyS
						)
			);
	}
	if (heard.out && !heard.bike) cues.push(cue('car_door_slam', L.door));
	const s = heard.step;
	let squeal = false;
	let scrape = false;
	let crunch = !!heard.hit;
	if (s) {
		if (s.rev && !heard.bike)
			cues.push(cue(take(['car_accelerate_1', 'car_accelerate_2'] as const, pick), L.rev));
		if (s.died && !heard.bike)
			cues.push(
				cue(take(['car_engine_sputtering_1', 'car_engine_sputtering_2'] as const, pick), L.sputter)
			);
		if (
			!squealing &&
			// A bike's tyres, sliding round (#3587) too, are ./cycloneRide's (#3450): never both at once.
			!heard.bike &&
			((s.brake ?? 0) > DRIVE_SOUND.brakeSqueal || s.slide > DRIVE_SOUND.slideSqueal)
		) {
			cues.push(cue(take(['tire_squeal_1', 'tire_squeal_2'] as const, pick), L.squeal));
			squeal = true;
		}
		const bump = s.bump ?? 0;
		// The Cyclone armour's boot skid (#3372) has its own road/dirt sounds (core/audio/armour, #3448);
		// only a real wall bump during a skid plays the car's scrape/crunch here.
		if (bump > DRIVE_SOUND.scrape && !scraping) {
			cues.push(cue(take(['car_scrape_1', 'car_scrape_2'] as const, pick), L.scrape));
			scrape = true;
		}
		if (bump > crash) crunch = true;
	}
	return { cues, crunch, squeal, scrape };
}

/**
 * The idle loop for the car driven: which, how loud and how fast. Null when
 * nothing runs (a dead car). `top` is the class's own top speed, unboosted;
 * `boost` is the car record's (core/drive Drive `boost`, 0..1), never decided here.
 */
export function idleVoice(
	cls: CarClass,
	speed: number,
	top: number,
	runs: boolean,
	boost = 0
): { clip: IdleClip; gain: number; rate: number } | null {
	if (!runs) return null;
	const clip: IdleClip = cls === 'van' ? 'truck_idling_loop' : 'car_idling_loop';
	const u = Math.min(1, Math.max(0, Math.abs(speed) / Math.max(top, 1e-6)));
	const b = Math.min(1, Math.max(0, boost));
	const { rate, level } = DRIVE_SOUND;
	return {
		clip,
		gain:
			driveGain(DRIVE_SOUND.lufs.idle, IDLE_CLIPS[clip].lufs) *
			(level.still + (level.top - level.still) * u + DRIVE_SOUND.boost.level * b),
		rate: rate.still + (rate.top - rate.still) * u + DRIVE_SOUND.boost.rate * b
	};
}
