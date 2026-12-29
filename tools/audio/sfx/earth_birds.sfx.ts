import type { SfxOneShot } from '../sfxEntry';

// David's rooftop birds bursting up on Earth (#3467), 48 kHz stereo masters, auto-trimmed:
// - take 1: 2.280 s master to 1.860 s (0.185-2.045 s), -26.1 LUFS (Ogg), true peak
//   -3.6 dBFS (AAC -2.9 dBFS).
// - take 2: 3.000 s master to 2.845 s (0.000-2.845 s), -36.4 LUFS (Ogg), true peak
//   -19.5 dBFS (AAC -20.9 dBFS).
// core/audio/birds levels, pans and rotates the takes.
export default [
	{ name: 'earth_birds_1', master: 'earth_birds_1.wav' },
	{ name: 'earth_birds_2', master: 'earth_birds_2.wav' }
] satisfies readonly SfxOneShot[];
