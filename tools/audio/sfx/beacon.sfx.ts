import { BEACON_CLIP, BEACON_HEADROOM_DB } from '../../../src/core/audio/beacon';
import type { SfxOneShot } from '../sfxEntry';

// David's targeting beacon (#927), his own file: 3.4 s, 48 kHz stereo, peak
// -0.5 dBFS, near silent at both ends. Encoded BEACON_HEADROOM_DB down; the
// game loops it whole from the beacon (core/audio/beacon), so it is never
// trimmed (#1187).
export default {
	name: BEACON_CLIP.name,
	master: `${BEACON_CLIP.name}.wav`,
	gainDb: -BEACON_HEADROOM_DB,
	autoTrim: false
} satisfies SfxOneShot;
