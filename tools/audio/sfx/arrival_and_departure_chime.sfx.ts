import type { SfxOneShot } from '../sfxEntry';

// David's tram chime (#1016), supplied by him: 5 s, 48 kHz stereo, -33.1
// LUFS, peak -17.6 dBFS. Encoded as supplied; it plays as a film clip
// (core/audio/film FILM_USES.tramChime), so it is kept out of SFX_FILM's
// Ogg-to-AAC pass.
export default {
	name: 'arrival_and_departure_chime',
	master: 'arrival_and_departure_chime.wav'
} satisfies SfxOneShot;
