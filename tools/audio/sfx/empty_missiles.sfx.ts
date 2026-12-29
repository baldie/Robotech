import {
	EMPTY_MISSILES_CLIP,
	EMPTY_MISSILES_HEADROOM_DB
} from '../../../src/core/audio/emptyMissiles';
import type { SfxOneShot } from '../sfxEntry';

// David's out-of-missiles click (#989), his own file: 1 s, 48 kHz stereo,
// -23 LUFS, true peak -0.4 dBFS. Encoded EMPTY_MISSILES_HEADROOM_DB down;
// core/audio/emptyMissiles gives it back.
export default {
	name: EMPTY_MISSILES_CLIP.name,
	master: `${EMPTY_MISSILES_CLIP.name}.wav`,
	gainDb: -EMPTY_MISSILES_HEADROOM_DB
} satisfies SfxOneShot;
