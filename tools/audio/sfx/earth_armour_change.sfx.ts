import {
	ARMOUR_CHANGE_CLIP_NAMES,
	ARMOUR_CHANGE_HEADROOM_DB
} from '../../../src/core/audio/armourChange';
import type { SfxOneShot } from '../sfxEntry';

// David's Cyclone armour change sounds on Earth (#3447), hot 44.1 kHz stereo
// masters encoded ARMOUR_CHANGE_HEADROOM_DB down for codec headroom:
// - earth_armour_on (into armour): 1.300 s, -6.7 LUFS, true peak +0.7 dBFS;
//   auto-trimmed to 1.220 s (from 0.080 s), folded to mono, -14.9 LUFS, peak
//   -4.2 dBFS (AAC -4.3).
// - earth_armour_off (back to the bike): 1.206 s, -6.5 LUFS, true peak +0.8
//   dBFS; auto-trimmed to 1.096 s (from 0.110 s), stereo, -11.5 LUFS, peak
//   -3.6 dBFS (AAC -1.2).
// core/audio/armourChange levels them.
export default ARMOUR_CHANGE_CLIP_NAMES.map((name) => ({
	name,
	master: `${name}.wav`,
	gainDb: -ARMOUR_CHANGE_HEADROOM_DB
})) satisfies readonly SfxOneShot[];
