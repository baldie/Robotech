import type { SfxOneShot } from '../sfxEntry';

// David's shop purchase feedback (#2178): success chime (1.080 s, 3 dB down for
// codec headroom) and insufficient-Protoculture cue (0.350 s auto-trimmed from
// 1.000 s, peak -1.3 dBFS).
export default [
	{ name: 'purchase_completed', master: 'purchase_completed.wav', gainDb: -3 },
	{ name: 'purchase_failed', master: 'purchase_failed.wav' }
] satisfies readonly SfxOneShot[];
