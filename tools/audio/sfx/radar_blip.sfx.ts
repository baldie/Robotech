import { CITY_HEADROOM_DB } from '../../../src/core/audio/city';
import type { SfxOneShot } from '../sfxEntry';

// David's radar blip (#415), his own file: 1 s, peaking at -19.8 dBFS.
// Encoded with the city's headroom, like #225's.
export default {
	name: 'radar_blip',
	master: 'radar_blip.wav',
	gainDb: -CITY_HEADROOM_DB
} satisfies SfxOneShot;
