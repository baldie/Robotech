import { RIDER_LASER_CLIP, RIDER_LASER_HEADROOM_DB } from '../../../src/core/audio/riderLaser';
import type { SfxOneShot } from '../sfxEntry';

// David's rider gun shot on Earth (#3708, verdict A on #3369): his own 2.000 s
// 48 kHz stereo WAV master (L-R correlation 0.9989, folded to mono under
// ENCODE_DEFAULT), auto-trimmed to 1.995 s (0.005-2.000 s). At 0 dB Vorbis
// peaked +1.88 dBFS and AAC +0.32 dBFS; encoded RIDER_LASER_HEADROOM_DB (3 dB)
// down for headroom (-14.8 LUFS mono / -11.8 LUFS stereo-equiv, true peak
// -0.5 dBFS Ogg / -1.9 dBFS AAC). Plays for Earth's Cyclone armour
// gun at level 0 (core/audio/riderLaser); the hand blaster and saddle gun moved
// to `one_blast` (#4275).
export default {
	name: RIDER_LASER_CLIP.name,
	master: `${RIDER_LASER_CLIP.name}.wav`,
	gainDb: -RIDER_LASER_HEADROOM_DB
} satisfies SfxOneShot;
