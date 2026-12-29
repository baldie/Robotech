import { DOOR_CLIP_NAMES, DOOR_HEADROOM_DB } from '../../../src/core/audio/doors';
import type { SfxOneShot } from '../sfxEntry';

// David's door sounds for the shutters (#420), his own files: 1, 1 and 2 s,
// door_3 peaking at -1.9 dBFS. Encoded with headroom, like #225's.
export default DOOR_CLIP_NAMES.map((name): SfxOneShot => ({
	name,
	master: `${name}.wav`,
	gainDb: -DOOR_HEADROOM_DB
}));
