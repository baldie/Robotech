/**
 * The Earth town's wooden doors (#3366, #3456): David's door recordings, which
 * plays as one is shoved open, claps shut, or hits a stop, and how loud.
 * Engine-free; src/ui/swingDoorAudio plays what this says, on the engine's bus,
 * so the Sound mute, the hidden tab and MIA's hush cover it. The shutters' rush
 * (./doors) is a machine's, and stays in Macross City.
 *
 * `earth_door_open` plays when a door is pushed open; `earth_door_close` when a
 * leaf swings shut or hits a wall/stop. Each motion holds a list of takes so
 * additional takes from David never repeat back to back when added.
 *
 * Taste call (taste:audio): the sounds are David's; the levels, falloff, speed
 * curve and pitch wander are our guesses, not yet heard by David.
 */
import type { DoorSwing } from '../earth/swingDoors';

/**
 * The files as shipped (assets/audio/sfx/<name>.ogg, encoded from David's 48 kHz
 * stereo WAV masters, silence auto-trimmed; peaks below -3.7 dBFS so no headroom
 * cut is needed): integrated loudness (ffmpeg ebur128) and master length (s).
 */
export const SWING_DOOR_CLIPS = {
	earth_door_open: { lufs: -23.3, seconds: 1 },
	earth_door_close: { lufs: -26.3, seconds: 0.8065 }
} as const;
export type SwingDoorClip = keyof typeof SWING_DOOR_CLIPS;
export const SWING_DOOR_CLIP_NAMES = Object.keys(SWING_DOOR_CLIPS) as SwingDoorClip[];

/** What each door event plays: one of these, never the same twice running when several takes exist. */
export const SWING_DOOR_MOTIONS: Readonly<Record<DoorSwing['kind'], readonly SwingDoorClip[]>> = {
	push: ['earth_door_open'],
	shut: ['earth_door_close'],
	stop: ['earth_door_close']
};

export const SWING_SOUND = {
	/**
	 * Where each event lands at its hardest within `near` (m), in LUFS at the ear:
	 * over the pilot's wooden footsteps (-30, core/audio/steps) so a door opening
	 * or shutting carries clearly indoors and on a phone speaker, and just under
	 * Macross City's pneumatic shutters (-25/-26, core/audio/doors).
	 */
	lufs: { push: -27, shut: -26, stop: -29 },
	/** Floor on the speed curve so a slow-walking Soldier or sneaking pilot pushing a door is still clearly heard. */
	min: 0.35,
	/** The turn (radians/s) heard at its hardest. */
	full: 5,
	/** Heard whole within this (m); past it, falling off as 1/distance; not at all past `far`. */
	near: 2,
	far: 60,
	/** Each play's pitch wanders this much either way, so consecutive swings never sound identical. */
	jitter: 0.05
} as const;

/** One wooden door sound to play: which file, how loud, how fast. */
export interface SwingDoorPlay {
	readonly clip: SwingDoorClip;
	readonly gain: number;
	readonly rate: number;
}

/** The take each motion played last: when several takes exist, the next is never the same one. */
export type SwingDoorState = Readonly<Partial<Record<DoorSwing['kind'], number>>>;
export const SWING_DOORS_IDLE: SwingDoorState = {};

/**
 * The linear gain of `s` heard from `d` metres, including clip levelling for
 * its first take. Monotonic in `speed` and `1 / d`, zero at or past `far`.
 */
export function swingGain(s: Pick<DoorSwing, 'kind' | 'speed'>, d: number): number {
	return swingGainFor(s, SWING_DOOR_MOTIONS[s.kind][0]!, d);
}

function swingGainFor(
	s: Pick<DoorSwing, 'kind' | 'speed'>,
	clip: SwingDoorClip,
	d: number
): number {
	const { lufs, min, full, near, far } = SWING_SOUND;
	if (d >= far || s.speed <= 0) return 0;
	const level = 10 ** ((lufs[s.kind] - SWING_DOOR_CLIPS[clip].lufs) / 20);
	const force = min + (1 - min) * Math.min(1, s.speed / full);
	return (level * force * near) / Math.max(d, near);
}

/**
 * Picks the take, level and playback rate for `swing` heard from `d` metres.
 * Returns null when out of earshot or silent. `random` is 0..1.
 */
export function swingDoorSound(
	state: SwingDoorState,
	swing: Pick<DoorSwing, 'kind' | 'speed'>,
	d: number,
	random: () => number,
	motions: Readonly<Record<DoorSwing['kind'], readonly SwingDoorClip[]>> = SWING_DOOR_MOTIONS
): { state: SwingDoorState; play: SwingDoorPlay } | null {
	const { far } = SWING_SOUND;
	if (d >= far || swing.speed <= 0) return null;
	const clips = motions[swing.kind];
	const n = clips.length;
	const last = state[swing.kind] ?? -1;
	let turn = Math.min(n - 1, Math.floor(random() * n));
	if (n > 1 && turn === last) turn = (turn + 1 + Math.floor(random() * (n - 1))) % n;
	const clip = clips[turn]!;
	const gain = swingGainFor(swing, clip, d);
	if (gain <= 0) return null;
	return {
		state: { ...state, [swing.kind]: turn },
		play: {
			clip,
			gain,
			rate: 1 + (random() * 2 - 1) * SWING_SOUND.jitter
		}
	};
}
