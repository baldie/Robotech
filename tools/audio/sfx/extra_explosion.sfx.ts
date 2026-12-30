import type { SfxOneShot } from '../sfxEntry';

// David's extra explosion (#3743), supplied as Ogg Vorbis (2.800 s, 44.1 kHz,
// identical stereo channels folded to mono, true peak -0.2 dBFS), auto-trimmed
// from 0.251 s to 2.550 s and encoded 3 dB down for codec headroom (Vorbis
// overshot to +0.16 dBFS at unity; shipped mono Ogg: -15.8 LUFS, true peak
// -2.5 dBFS; AAC: -15.7 LUFS, -3.2 dBFS; stereo-upmixed -12.8 LUFS). Plays as a
// film clip (core/audio/film FILM_USES / PREVIOUS_FILM_USES), so it is kept out
// of SFX_FILM's Ogg-to-AAC pass.
export default {
	name: 'extra_explosion',
	master: 'extra_explosion.wav',
	gainDb: -3
} satisfies SfxOneShot;
