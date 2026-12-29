import type { SfxOneShot } from '../sfxEntry';

// David's hangar lift (#2419), supplied by him: 8 s, 48 kHz stereo, true
// peak -0.9 dBFS; auto-trimmed to 7.385 s (from 0.075 s). The motor winds up,
// runs, and stops on a clunk 5.1 s in, then rings out. It plays as a film clip
// (core/audio/film FILM_USES.hangarLift) as the U.N. Spacy hangar's deck
// leaves a stop, both ways, so it is kept out of SFX_FILM's Ogg-to-AAC pass.
export default { name: 'hangar_lift', master: 'hangar_lift.wav' } satisfies SfxOneShot;
