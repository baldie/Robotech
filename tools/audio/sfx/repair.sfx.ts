import { REPAIR_CLIP } from '../../../src/core/audio/repair';
import type { SfxOneShot } from '../sfxEntry';

// David's repair (#754), his own file: 3.28 s, 48 kHz stereo, true peak
// -3.2 dBFS, near silent at both ends. Encoded as supplied; the game loops
// it whole while the hold repairs (core/audio/repair), so it is never
// trimmed: the loop's length is REPAIR_CLIP.seconds (#1187).
export default {
	name: REPAIR_CLIP.name,
	master: `${REPAIR_CLIP.name}.wav`,
	autoTrim: false
} satisfies SfxOneShot;
