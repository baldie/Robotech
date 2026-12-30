/**
 * Being killed on foot on Earth (#3461): David's own recordings in place of the
 * Zentraedi explosion when an Invid claw, shot or blast catches the player on
 * foot on Earth. Engine-free: the clips' measurements, the target loudness
 * (solo vs under a blast) and non-repeating take selection.
 * src/ui/pilotDownAudio plays what this says on the killing blow's fader
 * (`engine.bus().own`), so it plays out past the MIA hush (#637) while the
 * Sound mute, world cover (#3304) and hidden-tab suspend still cover it.
 *
 * A blast that kills you on foot on Earth (a proximity mine, a Royal Command
 * Battloid's missile burst, or a collapsing house) still sounds like a blast,
 * with this under it (`blastLufs`).
 *
 * Taste call (taste:audio): the sounds are David's; the levels (solo and under
 * a blast) and end fades are guesses, not yet heard by him.
 */

/** dB taken off before encoding so neither Vorbis nor AAC overshoots full scale. */
export const PILOT_DOWN_HEADROOM_DB = 4;

/**
 * The shipped clips as encoded (assets/audio/sfx/earth_pilot_down_*.ogg, mono,
 * encoded PILOT_DOWN_HEADROOM_DB down), measured with ffmpeg's ebur128:
 * integrated loudness, true peak and length.
 */
export const PILOT_DOWN_CLIPS = {
	earth_pilot_down_1: { lufs: -11.5, peakDb: -2.3, seconds: 1.216 },
	earth_pilot_down_2: { lufs: -12.0, peakDb: -2.5, seconds: 1.315 }
} as const;

export type PilotDownClip = keyof typeof PILOT_DOWN_CLIPS;
export const PILOT_DOWN_CLIP_NAMES = Object.keys(PILOT_DOWN_CLIPS) as PilotDownClip[];

/** Core event on `RunStep.pilotDown` (#3461): the player was killed on foot on Earth this step. */
export interface PilotDownEvent {
	/**
	 * True when a blast killed them (a proximity mine, a Royal Command missile
	 * burst, or a house coming down): the blast still sounds like a blast, with
	 * this played under it.
	 */
	readonly blast: boolean;
}

export const PILOT_DOWN_SOUND = {
	/**
	 * Loudness at the ear (LUFS) when a claw, shot, fall or the Flowers of Life
	 * (#3945) kills you on foot on Earth: matches the kill sound it replaces
	 * (core/audio/film FILM_USES.kill, -19 LUFS), clear and heavy on a phone speaker.
	 */
	lufs: -19,
	/**
	 * Loudness at the ear (LUFS) when a blast kills you: 3 LU under the -19 LUFS
	 * blast so the blast still leads and this sits audibly under it without
	 * clipping.
	 */
	blastLufs: -22,
	/** Short fades at both ends: both masters end hot, so ramps prevent clicks. */
	fadeInS: 0.005,
	fadeOutS: 0.04
} as const;

export interface PilotDownCue {
	readonly clip: PilotDownClip;
	readonly gain: number;
}

/** Linear gain that lands `clip` at `blast ? blastLufs : lufs`. */
export function pilotDownGain(clip: PilotDownClip, blast = false): number {
	const target = blast ? PILOT_DOWN_SOUND.blastLufs : PILOT_DOWN_SOUND.lufs;
	return 10 ** ((target - PILOT_DOWN_CLIPS[clip].lufs) / 20);
}

/**
 * Picks the next take without repeating `last` back to back. With two takes
 * this strictly alternates; with three or more, `roll` (in [0, 1)) selects
 * evenly among the remaining takes.
 */
export function pickPilotDownClip(last: PilotDownClip | null, roll = 0): PilotDownClip {
	const pool =
		last && PILOT_DOWN_CLIP_NAMES.length > 1
			? PILOT_DOWN_CLIP_NAMES.filter((c) => c !== last)
			: PILOT_DOWN_CLIP_NAMES;
	const clamped = Math.max(0, Math.min(0.999999, roll));
	return pool[Math.floor(clamped * pool.length)]!;
}

/** The clip and gain to play for an Earth on-foot death. */
export function pilotDownCue(blast: boolean, last: PilotDownClip | null, roll = 0): PilotDownCue {
	const clip = pickPilotDownClip(last, roll);
	return { clip, gain: pilotDownGain(clip, blast) };
}
