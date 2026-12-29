import type { SfxOneShot } from '../sfxEntry';

// The shield hit (#720): David's own shields_hit.wav, replacing #190's
// placeholder. 0.69 s, 48 kHz stereo, true peak -2.4 dBFS. Encoded as supplied.
export default { name: 'shield_hit', master: 'shield_hit.wav' } satisfies SfxOneShot;
