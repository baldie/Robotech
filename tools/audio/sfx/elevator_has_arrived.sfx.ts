import type { SfxOneShot } from '../sfxEntry';

// David's lift arrival chime (#867), supplied by him: 2 s, 48 kHz stereo,
// true peak -2.8 dBFS, silent after about 1.3 s. Encoded as supplied; it
// plays as a film clip (core/audio/film FILM_USES.liftChime), so it is kept
// out of SFX_FILM's Ogg-to-AAC pass.
export default {
	name: 'elevator_has_arrived',
	master: 'elevator_has_arrived.wav'
} satisfies SfxOneShot;
