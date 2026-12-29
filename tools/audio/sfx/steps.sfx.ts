import { STEP_CLIP_NAMES, STEP_UNTRIMMED } from '../../../src/core/audio/steps';
import type { SfxOneShot } from '../sfxEntry';

// David's footsteps on foot (#416): concrete and grass runs of steps, and
// one on broken glass. Peaks -5.9 dBFS at most: encoded as supplied.
// The indoor and metal runs (#1257) are time-stretched to the concrete's
// cadence (core/audio/steps STEP_STRETCH), and the Earth wooden floor run
// (`earth_footstep_wood_loop`, #3456: 3.08 s, 48 kHz stereo folded to mono,
// five isolated steps, peak -11.9 dBFS) is sliced by times measured on its
// master, so none of those three are trimmed.
export default STEP_CLIP_NAMES.map((name): SfxOneShot => ({
	name,
	master: `${name}.wav`,
	...(STEP_UNTRIMMED.has(name) ? { autoTrim: false as const } : {})
}));
