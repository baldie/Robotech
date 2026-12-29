import { PILOT_DOWN_CLIP_NAMES, PILOT_DOWN_HEADROOM_DB } from '../../../src/core/audio/pilotDown';
import type { SfxOneShot } from '../sfxEntry';

// David's killed-on-foot sounds on Earth (#3461): 1.216 s and 1.315 s masters
// (44.1 kHz, identical stereo channels folded to mono), hot (-4.4 and -4.9 LUFS,
// true peaks +1.2 and +1.0 dBFS), encoded PILOT_DOWN_HEADROOM_DB down for codec
// headroom (shipped mono Oggs: -11.5 and -12.0 LUFS, peaks -2.3 and -2.5 dBFS;
// AAC peaks -1.93 and -3.09 dBFS); core/audio/pilotDown levels them.
export default PILOT_DOWN_CLIP_NAMES.map((name) => ({
	name,
	master: `${name}.wav`,
	gainDb: -PILOT_DOWN_HEADROOM_DB
})) satisfies readonly SfxOneShot[];
