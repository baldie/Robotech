import { SUIT_BUTTON_CLIP, SUIT_BUTTON_HEADROOM_DB } from '../../../src/core/audio/suitButton';
import type { SfxOneShot } from '../sfxEntry';

// David's suit radar button (#1158), his own file: 1 s, 48 kHz stereo,
// -23.4 LUFS, true peak -2.7 dBFS. Encoded SUIT_BUTTON_HEADROOM_DB down;
// core/audio/suitButton gives it back.
export default {
	name: SUIT_BUTTON_CLIP.name,
	master: `${SUIT_BUTTON_CLIP.name}.wav`,
	gainDb: -SUIT_BUTTON_HEADROOM_DB
} satisfies SfxOneShot;
