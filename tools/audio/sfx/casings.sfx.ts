import type { SfxOneShot } from '../sfxEntry';

// David's GU-11 brass clatters (#2310, #2327): 3 s masters, 48 kHz stereo, auto-trimmed to
// 1.87 s (shells_1, peak -5.4 dBFS) and 2.01 s (shells_2, peak -11.9 dBFS); core/audio/casings levels them.
export default [
	{ name: 'shells_1', master: 'shells_1.wav' },
	{ name: 'shells_2', master: 'shells_2.wav' }
] satisfies readonly SfxOneShot[];
