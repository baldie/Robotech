import { BLAST_CLIP, BLAST_HEADROOM_DB } from '../../../src/core/audio/blastDoors';
import type { SfxOneShot } from '../sfxEntry';

// David's blast doors (#658, decision #610), his own file: 3 s, true peak
// -0.9 dBFS. Encoded with the doors' headroom, whole: the game starts it
// BLAST_DOORS.offsetS in, measured on the master (#1187).
export default {
	name: BLAST_CLIP.name,
	master: `${BLAST_CLIP.name}.wav`,
	gainDb: -BLAST_HEADROOM_DB,
	autoTrim: false
} satisfies SfxOneShot;
