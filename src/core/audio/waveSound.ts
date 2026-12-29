/**
 * An Invid wave setting out, and one being over, on Earth (#3453): something low
 * and wrong far off in the desert, then a long breath out. By core's word in the
 * step (`RunStep.waves`, earth/invidWaves). Engine-free; src/ui/waveSoundAudio
 * plays what this says.
 *
 * David brought no file for either and said to use the city's sounds
 * (#3480 A), so both are cut from his own:
 *
 * - Setting out: the grind of his blast doors, which lets every wave into
 *   Macross City, slowed till it is a groan. Two takes, by turns.
 * - Over: the hiss his Veritech's hatch dies away on, at half its speed.
 *
 * Neither has a side or a distance: it never says where they are coming from.
 * The first wave has no sound of its own: its one Invid is already behind the
 * player as the run begins.
 *
 * Taste call (taste:audio): which sounds, how they are cut and how loud are
 * guesses, not yet heard by David.
 */
import type { RunStep } from '../run';

export type WaveClip = 'blast_doors' | 'exiting_veritech';

/** A stretch of a clip, and how it is played. */
export interface WaveCue {
	readonly clip: WaveClip;
	/** Where in the clip it starts, and how much of it is played (s of the clip). */
	readonly from: number;
	readonly take: number;
	/** How much slower it is played, and lower with it. */
	readonly rate: number;
	/** Nothing below the one or above the other (Hz). */
	readonly above: number;
	readonly below: number;
	/** Loudness of the stretch so played, at a gain of 1 (LUFS, ffmpeg's ebur128), and where it lands. */
	readonly measured: number;
	readonly lufs: number;
	/** Seconds after the step it starts, and those it swells and dies away over. */
	readonly delayS: number;
	readonly swellS: number;
	readonly fadeS: number;
}

const GROAN = {
	clip: 'blast_doors',
	above: 60,
	below: 1400,
	lufs: -19,
	delayS: 0,
	swellS: 0.5,
	fadeS: 1.1
} as const;

export const WAVE_SOUND = {
	start: [
		{ ...GROAN, from: 1.05, take: 1.8, rate: 0.62, measured: -20.5 },
		{ ...GROAN, from: 0.95, take: 1.5, rate: 0.52, measured: -21.6 }
	],
	/** Once the last one's own end has been heard. */
	over: {
		clip: 'exiting_veritech',
		from: 0.55,
		take: 1.2,
		rate: 0.5,
		above: 400,
		below: 6000,
		measured: -24.8,
		lufs: -23,
		delayS: 0.9,
		swellS: 0.35,
		fadeS: 0.8
	}
} as const satisfies { readonly start: readonly WaveCue[]; readonly over: WaveCue };

/** The linear gain that lands a cue at its `lufs`. */
export const waveGain = ({ lufs, measured }: WaveCue): number => 10 ** ((lufs - measured) / 20);

/** How long a cue sounds (s). */
export const waveSeconds = ({ take, rate }: WaveCue): number => take / rate;

/** What this step's word asks to be played: nothing, nearly always. */
export function waveCue({ waves }: Pick<RunStep, 'waves'>): WaveCue | null {
	if (!waves) return null;
	const { start, over } = WAVE_SOUND;
	if (waves.breach !== null) return start[waves.breach % start.length]!;
	return waves.cleared !== null ? over : null;
}
