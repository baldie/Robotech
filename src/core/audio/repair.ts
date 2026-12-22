/**
 * The repair's sound (#754): David's own `repair.wav`, played while the hold
 * repairs the Veritech (core/depot/repair). Engine-free; src/ui/repairAudio
 * plays what this says on the engine's bus, so the Sound mute, the hidden-tab
 * suspend and the MIA hush cover it.
 *
 * The file is 3.28 s: a tool's clack at the start, a breath, then ratcheting
 * and clanking to 2.6 s, dying away to silence by its end. The hold is 5 s
 * (HOLDS.repair, core/hold, #1764), so it loops, the whole file, for as long as the ring
 * fills: both ends are near silent, so the seam needs no crossfade. It sounds
 * only while the key is held and the ring is filling; let go, it fades out
 * at once, and held again it picks up where the hold is (the hold's time into
 * the loop), so the work carries on as the ring does. When the ring fills,
 * the toolkit is spent and it stops with it.
 *
 * Taste call (taste:audio): the sound is David's; the loop, the level and the
 * fades are guesses, cheap to change.
 */

/**
 * The file as supplied (assets/audio/sfx/repair.wav; 48 kHz stereo), measured
 * with ffmpeg's ebur128: -16.3 LUFS integrated, true peak -3.2 dBFS. Encoded
 * as supplied, so `lufs` is the file as shipped.
 */
export const REPAIR_CLIP = {
	name: 'repair',
	lufs: -16.3,
	seconds: 3.28
} as const;

export const REPAIR_SOUND = {
	/**
	 * Where it lands at the ear, in LUFS of the file: the pilot's own hands,
	 * over their footsteps (-31, core/audio/steps) and the shutters (-25), under
	 * a missile burst on a wall (-21).
	 */
	lufs: -24,
	/** Seconds it fades in over: a start mid-file never clicks. */
	fadeInS: 0.02,
	/** Seconds it fades out over when the key is let go or the ring fills. */
	fadeOutS: 0.12
} as const;

/** The linear gain that lands the file at REPAIR_SOUND.lufs. */
export function repairGain(): number {
	return 10 ** ((REPAIR_SOUND.lufs - REPAIR_CLIP.lufs) / 20);
}

/** Start it, stop it, or leave it be. */
export type RepairCue = 'start' | 'stop' | null;

/**
 * One frame: `playing` whether it sounds now, `filling` whether the hold is
 * repairing (the key held beside the damaged Veritech with a kit, the ring not
 * yet full). What to do about it.
 */
export function repairCue(playing: boolean, filling: boolean): RepairCue {
	if (filling && !playing) return 'start';
	if (!filling && playing) return 'stop';
	return null;
}

/** Seconds into the file a start plays from: the hold's own time, round the loop. */
export function repairOffsetS(heldMs: number, seconds: number = REPAIR_CLIP.seconds): number {
	if (!(seconds > 0) || !(heldMs > 0)) return 0;
	return (heldMs / 1000) % seconds;
}
