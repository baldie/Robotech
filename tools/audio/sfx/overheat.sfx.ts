import { OVERHEAT_CLIP_NAMES, OVERHEAT_HEADROOM_DB } from '../../../src/core/audio/overheat';
import type { SfxOneShot } from '../sfxEntry';

// David's gun overheat (#799, #3451), his own files: the barrel's overheat (2 s,
// true peak +0.6 dBFS since its 2026-12-12 replacement, #1092), the trigger
// pulled while it cools (0.49 s, true peak -0.6 dBFS), and Earth's gun
// overheat (0.61 s, auto-trimmed to 0.32 s, -17.9 LUFS, true peak -0.8 dBFS;
// at full level Vorbis decoded +0.15 dBFS past full scale). Encoded
// OVERHEAT_HEADROOM_DB down; core/audio/overheat gives it back.
export default OVERHEAT_CLIP_NAMES.map((name): SfxOneShot => ({
	name,
	master: `${name}.wav`,
	gainDb: -OVERHEAT_HEADROOM_DB
}));
