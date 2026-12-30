import { CITY_CLIP_NAMES, CITY_HEADROOM_DB } from '../../../src/core/audio/city';
import type { SfxOneShot } from '../sfxEntry';

// David's city destruction sounds (#225), his own files. Most reach full
// scale, and AAC overshot concrete_damage to +1.5 dBFS, so each is
// encoded CITY_HEADROOM_DB down; core/audio/city's levels are measured on
// the files as shipped (that is, with this taken off).
// David's wood_splinter_1 to _3 (#3454), a timber house hit, are among them:
// 1.28, 1.28 and 0.81 s, 48 kHz stereo, -10.1, -15.1 and -18.5 LUFS, true peaks
// +0.3, +0.2 and -1.4 dBFS; at full level the first two decoded past full scale.
export default CITY_CLIP_NAMES.map((name): SfxOneShot => ({
	name,
	master: `${name}.wav`,
	gainDb: -CITY_HEADROOM_DB
}));
