// Muffled indoors (#719, core/audio/muffle): the engine's outside bus. What
// plays into `input` reaches `out` dry on the street, and through a low-pass a
// few dB down with the pilot indoors, the two crossfaded so the street is
// untouched. `thump` is the low-shelf lift a hit on the pilot's own building
// lands through. Built only with the experiment on: off, nothing changes.
import { MUFFLE, MUFFLE_TAU, muffleMix } from '../core/audio/muffle';

export interface MuffleBus {
	/** The outside's sounds play into this. */
	readonly input: AudioNode;
	/** A hit on the pilot's own building plays into this: heavy, close, unfiltered. */
	readonly thump: AudioNode;
	/** Indoors or out, gliding there (MUFFLE.glideS), or at once with `glide` false. */
	set(indoors: boolean, glide?: boolean): void;
}

/** Builds the outside bus on `ctx`, into `out`. Without a BiquadFilterNode, indoors is the trim alone. */
export function createMuffleBus(ctx: BaseAudioContext, out: AudioNode): MuffleBus {
	const input = ctx.createGain();
	input.gain.value = 1;
	const dry = ctx.createGain();
	input.connect(dry);
	dry.connect(out);
	const filters = typeof ctx.createBiquadFilter === 'function';
	let wet: GainNode | null = null;
	let thump: AudioNode = out;
	if (filters) {
		const walls = ctx.createBiquadFilter();
		walls.type = 'lowpass';
		walls.frequency.value = MUFFLE.cutoffHz;
		walls.Q.value = Math.SQRT1_2;
		wet = ctx.createGain();
		input.connect(walls);
		walls.connect(wet);
		wet.connect(out);
		const shelf = ctx.createBiquadFilter();
		shelf.type = 'lowshelf';
		shelf.frequency.value = MUFFLE.thumpHz;
		shelf.gain.value = MUFFLE.thumpDb;
		shelf.connect(out);
		thump = shelf;
	}
	function set(indoors: boolean, glide = true) {
		const mix = muffleMix(indoors);
		// Without the filter, indoors is the dry path at the wet's level.
		const levels = wet ? mix : { dry: indoors ? mix.wet : 1, wet: 0 };
		const t = ctx.currentTime;
		const to = (param: AudioParam, value: number) => {
			if (glide) param.setTargetAtTime(value, t, MUFFLE_TAU);
			else param.value = value;
		};
		to(dry.gain, levels.dry);
		if (wet) to(wet.gain, levels.wet);
	}
	set(false, false);
	return { input, thump, set };
}
