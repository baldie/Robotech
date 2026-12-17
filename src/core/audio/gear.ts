/**
 * The fighter's landing gear, heard (#1513): David's `landing_gear` clip for
 * the gear going down and coming up, and the cars' tire squeal (core/audio/
 * drive) for the touchdown. Engine-free; src/ui/gearAudio plays what this
 * says on the engine's bus, so the Sound mute and the hidden-tab suspend
 * cover it.
 *
 * Render only reacts (CLAUDE.md "Loop features"): each sound answers one core
 * event in the step's `landing` (gear down, gear up, touched down).
 *
 * Taste call (taste:audio): the sounds are David's; the levels are guesses,
 * not yet heard by him.
 */
import { DRIVE_CLIPS, driveGain } from './drive';

/**
 * `landing_gear.ogg` as encoded: integrated loudness (ffmpeg ebur128, LUFS) and
 * length (s). Re-measured for David's new_landing_gear.wav (#1838), encoded
 * 3 dB down from its full-scale master (tools/audio/sfx-loops.ts).
 */
export const GEAR_CLIP = { lufs: -20.6, seconds: 1.99 } as const;

export const GEAR_SOUND = {
	/** Where each lands at the ear (LUFS): the pilot's own craft, under its engines. */
	lufs: { gear: -22, screech: -21 },
	/** A touchdown slower than this (m/s) rolls on quietly: no squeal. */
	screechSpeed: 10
} as const;

export type GearClip = 'landing_gear' | 'tire_squeal_1' | 'tire_squeal_2';

export interface GearHeard {
	readonly gear?: 'down' | 'up';
	readonly touchdown?: { readonly speed: number };
}

export interface GearCue {
	readonly clip: GearClip;
	readonly gain: number;
}

/**
 * What one step's `landing` sounds: the gear's whine either way, and the
 * screech on a touchdown. `pick` (the run's step count, never Math.random)
 * chooses the squeal's take.
 */
export function gearCues(heard: GearHeard, pick: number): GearCue[] {
	const cues: GearCue[] = [];
	if (heard.gear)
		cues.push({ clip: 'landing_gear', gain: 10 ** ((GEAR_SOUND.lufs.gear - GEAR_CLIP.lufs) / 20) });
	if (heard.touchdown && heard.touchdown.speed >= GEAR_SOUND.screechSpeed) {
		const clip = pick % 2 === 0 ? 'tire_squeal_1' : 'tire_squeal_2';
		cues.push({ clip, gain: driveGain(GEAR_SOUND.lufs.screech, DRIVE_CLIPS[clip].lufs) });
	}
	return cues;
}
