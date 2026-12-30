import type { SfxOneShot } from '../sfxEntry';

// David's Invid charge-up warning on Earth (#3747): 1.000 s master (48 kHz
// stereo, -13.2 LUFS, true peak -1.7 dBFS). Trimmed to 0.905 s to drop the
// silent tail past 0.90 s so its climax lines up cleanly with the shot.
// core/audio/invidWeapons levels, pans and aligns it to each weapon's charge.
export default {
	name: 'earth_invid_laser_powering_up',
	master: 'earth_invid_laser_powering_up.wav',
	trim: { from: 0, to: 0.905, fadeInS: 0.005, fadeOutS: 0.015 }
} satisfies SfxOneShot;
