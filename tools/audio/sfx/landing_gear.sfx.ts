import type { SfxOneShot } from '../sfxEntry';

// David's landing_gear (#1513), replaced 2026-12-16 by his new_landing_gear.wav
// (#1838): the fighter's gear swinging down or up, one clip for both. 48 kHz
// stereo, 2.0 s, the master peaking at full scale (-17.5 LUFS), so it is
// encoded 3 dB down for codec headroom; core/audio/gear sets its level.
export default {
	name: 'landing_gear',
	master: 'landing_gear.wav',
	gainDb: -3
} satisfies SfxOneShot;
