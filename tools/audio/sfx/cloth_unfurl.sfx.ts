import { JET_CLOTH_HEADROOM_DB, JET_CLOTH_TRIM } from '../../../src/core/audio/jetCloth';
import type { SfxOneShot } from '../sfxEntry';

// David's cloth coming off a jet in the hangar (#4493): a 3.080 s 48 kHz stereo
// master, peak -1.7 dBFS. Trimmed by hand, because the automatic trim ends at
// 2.520 s and its last rustle is at 2.67 s; core/audio/jetCloth levels it.
export default {
	name: 'cloth_unfurl',
	master: 'cloth_unfurl.wav',
	gainDb: -JET_CLOTH_HEADROOM_DB,
	trim: JET_CLOTH_TRIM
} satisfies SfxOneShot;
