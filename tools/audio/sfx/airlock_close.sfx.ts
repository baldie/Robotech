import { AIRLOCK_TRIM } from '../../../src/core/audio/raidShutter';
import type { SfxOneShot } from '../sfxEntry';

// David's airlock close (#850 C), supplied by him: 4.08 s, 48 kHz stereo,
// true peak -0.9 dBFS. A pressure rush, then the clang 1.88 s in, then the
// hiss dying away by about 3.4 s. The raid shutter slams shut in RAID.shutMs
// (0.65 s), so only AIRLOCK_TRIM ships: from a slam's length before the
// clang, so it lands as the shutter hits the bottom, to the tail's end. It
// plays as a film clip (core/audio/film FILM_USES.shutterSlam), so it is
// kept out of SFX_FILM's Ogg-to-AAC pass.
export default {
	name: 'airlock_close',
	master: 'airlock_close.wav',
	trim: AIRLOCK_TRIM
} satisfies SfxOneShot;
