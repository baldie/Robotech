import { TODAY_BEFORE_1187 } from '../encode-settings';
import { DISC_INSERT_LIMIT, type SfxOneShot } from '../sfxEntry';

// The disc going into the boombox (#881), supplied by David: 0.69 s, 48 kHz
// stereo, peak -8 dBFS. Raised and limited (DISC_INSERT_LIMIT, #993); it
// plays as a film clip (core/audio/film FILM_USES.discInsert), so it is
// kept out of SFX_FILM's Ogg-to-AAC pass.
// AAC 96k decoded it +0.9 dBFS past full scale (#1221): its AAC stays at
// today's 160k.
export default {
	name: 'boombox_disc_insert',
	master: 'boombox_disc_insert.wav',
	...DISC_INSERT_LIMIT,
	encode: { aacKbps: TODAY_BEFORE_1187.aacKbps }
} satisfies SfxOneShot;
