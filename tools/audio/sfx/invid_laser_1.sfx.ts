import type { SfxOneShot } from '../sfxEntry';

// David's Invid shot sound on Earth (#3747): supplied as 44.1 kHz stereo Ogg
// (1.616 s, identical channels folded to mono, -10.4 LUFS, true peak -0.4 dBFS),
// decoded to float WAV by audio:add. Trimmed from 0.215 s to drop the silent/hiss
// lead-in so the laser blast lands on the shot, and encoded 3 dB down for codec
// headroom. core/audio/invidWeapons levels and pitch-shifts it by Invid size.
export default {
	name: 'invid_laser_1',
	master: 'invid_laser_1.wav',
	gainDb: -3,
	trim: { from: 0.215, to: 1.616, fadeInS: 0.005, fadeOutS: 0.02 }
} satisfies SfxOneShot;
