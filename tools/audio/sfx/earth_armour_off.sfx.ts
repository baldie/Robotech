import type { SfxOneShot } from '../sfxEntry';

// David's Cyclone armour-off sound on Earth (#3447): 1.718 s master (44.1 kHz,
// identical stereo channels folded to mono), auto-trimmed to 1.693 s (from 0.025 s),
// -21.8 LUFS (mono Ogg), true peak -7.9 dBFS (AAC -7.85 dBFS); core/audio/armourChange levels it.
export default { name: 'earth_armour_off', master: 'earth_armour_off.wav' } satisfies SfxOneShot;
