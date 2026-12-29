/**
 * The pilot's footsteps on foot (#416): David's three recordings, which one
 * plays for each footfall, and how loud. Engine-free; src/ui/stepAudio.ts
 * plays what this says, on the engine's bus, so the Sound mute and the
 * hidden-tab suspend cover them.
 *
 * Two of the files are runs of steps, not one: `footsteps_concrete` holds
 * eight on a hard floor (seven used), `footsteps_grass` nine on grass. Each footfall plays
 * one of those steps (a slice: where it starts and how long it rings), never
 * the same slice twice in a row. The third, `single_footstep_on_broken_glass`,
 * is one step crunching glass: it plays instead of the floor's when the foot
 * comes down on the glitter a broken pane left (core/city/glass, #363).
 *
 * A landing from a jump or a fall is the floor's step played heavier: louder
 * and a little slower, harder the faster it came down.
 *
 * Indoors (every floor inside a building, the depots' bunkers too) the foot
 * plays David's `footsteps_indoor`, inside the Earth town's wooden homes
 * (#2912, #3456) his `earth_footstep_wood_loop`, and on metal (a lift car's
 * floor) his `footsteps_metal` (#1257): the indoor and metal runs are
 * time-stretched to the concrete's cadence (STEP_STRETCH).
 *
 * Taste call (taste:audio): the sounds are David's; the levels, the slices and
 * the landing's weight are our guesses, cheap to change.
 */

/** What the foot comes down on. */
export type StepSurface = 'concrete' | 'grass' | 'glass' | 'indoor' | 'metal' | 'wood';

/**
 * The files as supplied (assets/audio/sfx/<name>.wav; 48 kHz stereo),
 * measured with ffmpeg's ebur128 over the whole file, gaps and all:
 * integrated loudness, length. Encoded as they are: none reaches -5 dBFS.
 */
export const STEP_CLIPS = {
	footsteps_concrete: { lufs: -28.8, seconds: 2.25 },
	footsteps_grass: { lufs: -37.0, seconds: 3.0 },
	single_footstep_on_broken_glass: { lufs: -27.1, seconds: 0.4865 },
	// David's indoor and metal runs (#1257), time-stretched with ffmpeg's
	// atempo (pitch kept) to the concrete run's cadence (STEP_STRETCH), and
	// measured the same way on the stretched masters. The indoor run is his
	// footsteps_indoors.wav of 2026-12-16 (#1859): a quiet take, peaking
	// -19.3 dBFS. Its encode is folded to mono and reads -46.5 LUFS (Ogg),
	// -46.3 (AAC): the master's level less the fold's 3 dB, heard the same
	// on both speakers, like the concrete and metal runs.
	footsteps_indoor: { lufs: -43.2, seconds: 2.826 },
	footsteps_metal: { lufs: -27.1, seconds: 5.678 },
	// David's wooden floor run on Earth (#3456): 3.08 s, 48 kHz stereo (folded
	// to mono by the encoder, redundant stereo: the mono encode reads -36.6 LUFS
	// in ebur128, the master's level less the fold's 3 dB, heard the same on both
	// speakers like footsteps_indoor), five isolated steps on hollow boards with
	// occasional creaks, peaking -11.9 dBFS. Never trimmed, for the slices below.
	earth_footstep_wood_loop: { lufs: -33.5, seconds: 3.08 },
	// The pilot's jump (#757): David's `pilot_jump.wav`, 1 s, the push itself
	// in its first 0.31 s; peaks -10.8 dBFS. Rides with the steps: same bus, same fetch.
	pilot_jump: { lufs: -24.7, seconds: 1 }
} as const;
export type StepClip = keyof typeof STEP_CLIPS;
export const STEP_CLIP_NAMES = Object.keys(STEP_CLIPS) as StepClip[];

/**
 * How #1257's runs were made to step at the concrete run's cadence, the one
 * that fits the walk (#416): one step every 0.28 s in footsteps_concrete
 * (heel strikes 0.41 to 1.53 s, read off a 10 ms envelope). David's
 * footsteps_indoor (#1859's take) stepped every 0.298 s (ten strikes, 0.23
 * to 2.91 s), his footsteps_metal every 0.547 s (nineteen, 0.79 to 10.63 s).
 * Each was sped up by the ratio with ffmpeg's atempo, which keeps the pitch:
 * `atempo=1.0636` and `atempo=1.9524`. Re-measured, both step every 0.28 s.
 */
export const STEP_STRETCH = {
	period: 0.28,
	footsteps_indoor: { period: 0.2978, atempo: 1.0636 },
	footsteps_metal: { period: 0.5467, atempo: 1.9524 }
} as const;

/** The runs sliced at times measured on their masters, which the encode must not trim (tools/audio/sfx-loops). */
export const STEP_UNTRIMMED: ReadonlySet<string> = new Set<StepClip>([
	'footsteps_indoor',
	'footsteps_metal',
	'earth_footstep_wood_loop'
]);

/**
 * Where each step starts in its file (s), read off a 20 ms envelope of the
 * file: 20 ms before each heel strike, so the attack is whole. Each rings for
 * `length` s, short of the next step's start.
 */
export const STEP_SLICES: Readonly<
	Record<StepSurface, { clip: StepClip; starts: readonly number[]; length: number }>
> = {
	concrete: {
		clip: 'footsteps_concrete',
		// The eighth, at 2.08 s, is cut short by the file's end: left out.
		starts: [0.14, 0.38, 0.66, 0.94, 1.22, 1.5, 1.78],
		length: 0.24
	},
	grass: {
		clip: 'footsteps_grass',
		starts: [0, 0.3, 0.64, 1.0, 1.36, 1.72, 2.06, 2.36, 2.66],
		length: 0.3
	},
	glass: { clip: 'single_footstep_on_broken_glass', starts: [0], length: 0.4865 },
	// Stretched (STEP_STRETCH): nine strikes; the tenth, at 2.75 s, is cut short by the file's end.
	indoor: {
		clip: 'footsteps_indoor',
		starts: [0.21, 0.49, 0.79, 1.04, 1.34, 1.62, 1.91, 2.15, 2.45],
		length: 0.24
	},
	// Stretched (STEP_STRETCH): the strike at 1.25 s is left out (a scuff rings
	// into it), and the last, cut short by the file's end.
	metal: {
		clip: 'footsteps_metal',
		starts: [
			0.04, 0.38, 0.65, 0.95, 1.53, 1.81, 2.09, 2.38, 2.68, 2.94, 3.24, 3.51, 3.77, 4.03, 4.3, 4.56,
			4.85, 5.13
		],
		length: 0.24
	},
	// David's wooden floor run (#3456): five isolated steps, each ~0.24-0.28 s
	// long with >0.3 s of silence between them, so each slice lets the hollow
	// board and creak ring out whole without touching the next.
	wood: {
		clip: 'earth_footstep_wood_loop',
		starts: [0.01, 0.66, 1.27, 1.92, 2.56],
		length: 0.34
	}
};

/**
 * Where each surface lands, in LUFS of its file at the ear: well under the
 * Battloid's footfall (-21, core/audio/film) and the city's breaks
 * (core/audio/city), a person beside a 14 m machine. Grass is softer than
 * concrete underfoot, so its quieter file is lifted only part of the way.
 */
export const STEP_LUFS: Readonly<Record<StepSurface, number>> = {
	concrete: -31,
	grass: -36,
	glass: -29,
	// Indoors (#1257) at the concrete's level; metal rings, a shade over it.
	indoor: -31,
	metal: -30,
	// Wooden homes on Earth (#3456): a shade over indoor concrete so hollow
	// boards and creaks carry clearly inside a quiet house and on a phone speaker.
	wood: -30
};

/** A landing this fast (m/s down) and over is the heaviest (a drop of about 3 m). */
export const LANDING_FULL = 8;
/** At its heaviest, a landing is this much louder (linear)... */
export const LANDING_GAIN = 2;
/** ...and played this much slower. */
export const LANDING_RATE = 0.82;
/** Each step's pitch wanders this much either way, so a run is never a loop. */
export const STEP_JITTER = 0.06;

/** The linear gain that lands `clip` at `lufs`. */
export function stepGain(clip: StepClip, lufs: number): number {
	return 10 ** ((lufs - STEP_CLIPS[clip].lufs) / 20);
}

/** One step to play: which file, from where and for how long, how loud and how fast. */
export interface StepPlay {
	readonly clip: StepClip;
	readonly offset: number;
	readonly duration: number;
	readonly gain: number;
	readonly rate: number;
}

/** The slice each surface played last: the next is never the same one. */
export type StepState = Readonly<Partial<Record<StepSurface, number>>>;
export const STEPS_IDLE: StepState = {};

/**
 * A foot coming down on `surface`. `landed` is the landing's speed (m/s
 * down) for a landing, absent for a footfall. `random` is 0..1.
 */
export function stepSound(
	state: StepState,
	surface: StepSurface,
	random: () => number,
	landed?: number
): { state: StepState; play: StepPlay } {
	const slices = STEP_SLICES[surface];
	const n = slices.starts.length;
	const last = state[surface] ?? -1;
	let turn = Math.min(n - 1, Math.floor(random() * n));
	if (n > 1 && turn === last) turn = (turn + 1 + Math.floor(random() * (n - 1))) % n;
	const heavy = landed === undefined ? 0 : Math.min(1, Math.max(0, landed / LANDING_FULL));
	const jitter = 1 + (random() * 2 - 1) * STEP_JITTER;
	return {
		state: { ...state, [surface]: turn },
		play: {
			clip: slices.clip,
			offset: slices.starts[turn]!,
			duration: slices.length,
			gain:
				stepGain(slices.clip, STEP_LUFS[surface]) *
				(landed === undefined ? 1 : 1.3 + (LANDING_GAIN - 1.3) * heavy),
			rate: jitter * (landed === undefined ? 1 : 1 - (1 - LANDING_RATE) * (0.5 + 0.5 * heavy))
		}
	};
}

/**
 * Where the jump lands, in LUFS of its file at the ear (#757): level with the
 * concrete footstep (STEP_LUFS), so the push off sounds like one of the pilot's
 * own steps. Taste call (taste:audio), a guess, cheap to change.
 */
export const JUMP_LUFS = -31;

/** `?jumpsfx=off` (or 0, false) silences the pilot's jump sound alone; anything else leaves it on. */
export function pickJumpSfx(search: string): boolean {
	const raw = new URLSearchParams(search).get('jumpsfx')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/** The pilot's jump (#757): the whole file, its pitch wandering like a step's. `random` is 0..1. */
export function jumpSound(random: () => number): StepPlay {
	return {
		clip: 'pilot_jump',
		offset: 0,
		duration: STEP_CLIPS.pilot_jump.seconds,
		gain: stepGain('pilot_jump', JUMP_LUFS),
		rate: 1 + (random() * 2 - 1) * STEP_JITTER
	};
}
