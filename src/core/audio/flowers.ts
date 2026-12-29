/**
 * The Flowers of Life on Earth, heard (#3459): David's own recordings for
 * pushing through the vines (`earth_flower_brush_1..3`) and holding to pull a
 * pod (`earth_flower_pull_1..2`). Engine-free: each shipped clip's measured
 * loudness and length, the target mix levels, non-repeating take picks and the
 * pull hold's start/stop cue. `src/ui/flowerAudio.ts` plays what this says on
 * the engine's bus, so the Sound mute, the hidden-tab suspend and the MIA hush
 * cover it.
 *
 * The remaining sounds of #3459 (`earth_flower_turn_1..3`,
 * `earth_flower_snap_1..2`, `earth_pod_pickup`) are still pending; turning
 * keeps `ui/rustleAudio` and tearing keeps the pickup chime until they arrive.
 *
 * Taste call (taste:audio): the sounds are David's; the target levels, fades
 * and crossfade window are guesses, not yet heard by him.
 */

/** A mono file copied at unity to both L and R in Web Audio measures +3.01 dB louder in stereo. */
export const MONO_UPMIX_DB = 10 * Math.log10(2);

/**
 * The shipped clips as encoded (`assets/audio/sfx/<name>.ogg` and `.m4a`,
 * auto-trimmed; `earth_flower_pull_2` encoded -3 dB for AAC headroom),
 * measured with ffmpeg's ebur128: integrated loudness of the Ogg, worst true
 * peak across Ogg and AAC, trimmed length, and whether ENCODE_DEFAULT folded
 * the clip to mono.
 */
export const FLOWER_CLIPS = {
	earth_flower_brush_1: { lufs: -36.3, peakDb: -21.4, seconds: 1.88, mono: true },
	earth_flower_brush_2: { lufs: -26.7, peakDb: -6.8, seconds: 0.82, mono: true },
	earth_flower_brush_3: { lufs: -29.8, peakDb: -13.5, seconds: 0.92, mono: false },
	earth_flower_pull_1: { lufs: -30.1, peakDb: -4.6, seconds: 1.69, mono: false },
	earth_flower_pull_2: { lufs: -24.2, peakDb: -2.9, seconds: 0.87, mono: false }
} as const;

export type FlowerClip = keyof typeof FLOWER_CLIPS;
export const FLOWER_CLIP_NAMES = Object.keys(FLOWER_CLIPS) as FlowerClip[];

export const FLOWER_BRUSH_CLIPS = [
	'earth_flower_brush_1',
	'earth_flower_brush_2',
	'earth_flower_brush_3'
] as const satisfies readonly FlowerClip[];
export type FlowerBrushClip = (typeof FLOWER_BRUSH_CLIPS)[number];

export const FLOWER_PULL_CLIPS = [
	'earth_flower_pull_1',
	'earth_flower_pull_2'
] as const satisfies readonly FlowerClip[];
export type FlowerPullClip = (typeof FLOWER_PULL_CLIPS)[number];

export const FLOWER_SOUND = {
	/**
	 * Pushing through a patch's vines, in stereo-equivalent LUFS at the ear:
	 * clearly above the pilot's footsteps (-31 concrete, -36 grass) and the
	 * noticed hum (-32), under the Cyclone's standing hum (-20) and armour
	 * change (-22), and readable on a phone speaker.
	 */
	brushLufs: -26,
	/**
	 * Pulling at a pod while holding Use, in stereo-equivalent LUFS at the ear:
	 * close-up at the pilot's hands in the quiet between waves, just below the
	 * toolkit repair (-24) and keeping every codec's peak safely below 0 dBFS.
	 */
	pullLufs: -27,
	/** Brush fades (s): fast attack preserves brush_2's punch; short cut prevents piling up. */
	brushFadeInS: 0.005,
	brushFadeOutS: 0.03,
	brushCutS: 0.03,
	/** Pull fades (s): smooth entry, clean release when let go or torn, and overlap for short takes. */
	pullFadeInS: 0.015,
	pullFadeOutS: 0.06,
	/**
	 * When a pull take is shorter than the 1.65 s active hold (`earth_flower_pull_2`
	 * is 0.87 s), crossfade into a continuation this many seconds before it ends so
	 * the wrap has no audible join or gap even on slower frames.
	 */
	pullCrossfadeS: 0.12
} as const;

/** Stereo-equivalent integrated loudness of `clip` played at unity gain on Web Audio's stereo bus. */
export function flowerStereoLufs(clip: FlowerClip): number {
	const meta = FLOWER_CLIPS[clip];
	return meta.lufs + (meta.mono ? MONO_UPMIX_DB : 0);
}

/** Linear gain that lands `clip` at `targetLufs` stereo-equivalent LUFS. */
export function flowerGain(clip: FlowerClip, targetLufs: number): number {
	return 10 ** ((targetLufs - flowerStereoLufs(clip)) / 20);
}

export interface FlowerPlay<C extends FlowerClip = FlowerClip> {
	readonly clip: C;
	readonly gain: number;
}

/** The take played last for each moment, so no two consecutive plays repeat. */
export interface FlowerAudioState {
	readonly brush?: number;
	readonly pull?: number;
}

export const FLOWER_AUDIO_IDLE: FlowerAudioState = {};

function pickTake<C extends FlowerClip>(
	clips: readonly C[],
	last: number,
	random: () => number
): { readonly index: number; readonly clip: C } {
	const n = clips.length;
	let index = Math.min(n - 1, Math.floor(random() * n));
	if (n > 1 && index === last) index = (index + 1 + Math.floor(random() * (n - 1))) % n;
	return { index, clip: clips[index]! };
}

/** Next brush take and gain when the player pushes into a Flower of Life (`step.brushed`). */
export function brushSound(
	state: FlowerAudioState,
	random: () => number
): { readonly state: FlowerAudioState; readonly play: FlowerPlay<FlowerBrushClip> } {
	const { index, clip } = pickTake(FLOWER_BRUSH_CLIPS, state.brush ?? -1, random);
	return {
		state: { ...state, brush: index },
		play: { clip, gain: flowerGain(clip, FLOWER_SOUND.brushLufs) }
	};
}

/** Next pull take and gain when a pull hold starts (`run.cells.pull.heldMs > 0`). */
export function pullSound(
	state: FlowerAudioState,
	random: () => number
): { readonly state: FlowerAudioState; readonly play: FlowerPlay<FlowerPullClip> } {
	const { index, clip } = pickTake(FLOWER_PULL_CLIPS, state.pull ?? -1, random);
	return {
		state: { ...state, pull: index },
		play: { clip, gain: flowerGain(clip, FLOWER_SOUND.pullLufs) }
	};
}

/** Start the pull voice, stop it, or leave it be. */
export type PullCue = 'start' | 'stop' | null;

/** One frame of the pull hold: `playing` whether a pull voice is live, `pulling` whether the hold is active. */
export function pullCue(playing: boolean, pulling: boolean): PullCue {
	if (pulling && !playing) return 'start';
	if (!pulling && playing) return 'stop';
	return null;
}
