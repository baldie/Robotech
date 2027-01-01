import { ONE_BLAST_CLIP } from '../../../src/core/audio/riderLaser';
import type { SfxOneShot } from '../sfxEntry';

// The Earth rider's default single shot (#4275): David's own 0.613 s 44.1 kHz
// stereo `one_blast.ogg`, decoded once to a 32-bit float WAV master, shipped
// whole in stereo with no gain (-8.3 LUFS; peak -1.3 dBFS Ogg, -0.5 dBFS AAC).
// Plays for the hand blaster at level 0 and the Cyclone's saddle gun.
export default {
	name: ONE_BLAST_CLIP.name,
	master: `${ONE_BLAST_CLIP.name}.wav`
} satisfies SfxOneShot;
