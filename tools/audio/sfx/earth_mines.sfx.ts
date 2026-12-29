import type { SfxOneShot } from '../sfxEntry';

// David's proximity mine sounds on Earth (#3458):
// - plant thunk: 1.480 s master (48 kHz stereo), auto-trimmed to 0.465 s
//   (0.030-0.495 s), -33.8 LUFS (Ogg), true peak -9.92 dBFS (AAC -9.90 dBFS).
// - arming click: 0.486 s master (48 kHz stereo), shipped whole, -11.4 LUFS
//   (Ogg), true peak -6.92 dBFS (AAC -3.09 dBFS).
// core/audio/mines levels and places both.
export default [
	{ name: 'earth_mine_plant', master: 'earth_mine_plant.wav' },
	{ name: 'earth_mine_arm', master: 'earth_mine_arm.wav' }
] satisfies readonly SfxOneShot[];
