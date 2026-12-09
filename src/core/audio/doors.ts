/**
 * The shutters' sounds (#420): David's three door recordings, which plays when
 * a shutter goes up or comes down, and how loud. Engine-free; src/ui/doorAudio
 * plays what this says, on the engine's bus, so the Sound mute and the
 * hidden-tab suspend cover them. #465's lift doors are to reuse them.
 *
 * `door_1` and `door_2` are short pneumatic rushes, most of their sound in the
 * first 0.6 s: a shutter going up plays one of the two, never the same twice
 * running. `door_3` is the same rush with a long settling tail: a shutter
 * coming down to its sill plays it.
 *
 * Taste call (taste:audio): the sounds are David's; which is which, the
 * levels and the falloff are our guesses, cheap to change.
 */

/**
 * The files as supplied (assets/audio/sfx/<name>.wav; 48 kHz stereo), measured
 * with ffmpeg's ebur128 over the whole file: integrated loudness, true peak,
 * length. Encoded DOOR_HEADROOM_DB down (door_3 peaks at -1.9 dBFS), like
 * #225's city sounds; `lufs` here is the file as shipped, with that taken off.
 */
export const DOOR_HEADROOM_DB = 4;
export const DOOR_CLIPS = {
	door_1: { lufs: -19.3 - DOOR_HEADROOM_DB, seconds: 1 },
	door_2: { lufs: -18.7 - DOOR_HEADROOM_DB, seconds: 1 },
	door_3: { lufs: -16.9 - DOOR_HEADROOM_DB, seconds: 2 }
} as const;
export type DoorClip = keyof typeof DOOR_CLIPS;
export const DOOR_CLIP_NAMES = Object.keys(DOOR_CLIPS) as DoorClip[];

/** What each motion plays: one of these, never the same as last time it moved that way. */
export const DOOR_MOTIONS: Readonly<Record<'open' | 'close', readonly DoorClip[]>> = {
	open: ['door_1', 'door_2'],
	close: ['door_3']
};

/**
 * Where a shutter lands within `DOOR_NEAR` metres, in LUFS of its file at the
 * ear: over the pilot's own footsteps (-31, core/audio/steps), a machine the
 * size of a doorway moving beside them; well under the Battloid's footfall
 * (-21). The close is a shade softer than the open.
 */
export const DOOR_LUFS = { open: -25, close: -26 } as const;
/** Within this (m) a shutter is heard at DOOR_LUFS; past it, falling off as 1/distance. */
export const DOOR_NEAR = 2;
/** Each play's pitch wanders this much either way, so a street of them is never a loop. */
export const DOOR_JITTER = 0.04;

/** One door sound to play: which file, how loud, how fast. */
export interface DoorPlay {
	readonly clip: DoorClip;
	readonly gain: number;
	readonly rate: number;
}

/** The clip each motion played last. */
export type DoorState = Readonly<Partial<Record<'open' | 'close', number>>>;
export const DOORS_IDLE: DoorState = {};

/** A shutter `d` metres on plan from the pilot started `kind`. `random` is 0..1. */
export function doorSound(
	state: DoorState,
	kind: 'open' | 'close',
	d: number,
	random: () => number
): { state: DoorState; play: DoorPlay } {
	const clips = DOOR_MOTIONS[kind];
	const n = clips.length;
	const last = state[kind] ?? -1;
	let turn = Math.min(n - 1, Math.floor(random() * n));
	if (n > 1 && turn === last) turn = (turn + 1 + Math.floor(random() * (n - 1))) % n;
	const clip = clips[turn]!;
	const level = 10 ** ((DOOR_LUFS[kind] - DOOR_CLIPS[clip].lufs) / 20);
	const falloff = DOOR_NEAR / Math.max(d, DOOR_NEAR);
	return {
		state: { ...state, [kind]: turn },
		play: { clip, gain: level * falloff, rate: 1 + (random() * 2 - 1) * DOOR_JITTER }
	};
}
