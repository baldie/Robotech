import { CITY_HEADROOM_DB, GLASS_SHATTER_NAMES } from '../../../src/core/audio/city';
import type { SfxOneShot } from '../sfxEntry';

// David's five window shatters (#225): src/ui/glassAudio picks every
// glass_*.ogg at build time. Encoded with the city's headroom.
export default GLASS_SHATTER_NAMES.map((name): SfxOneShot => ({
	name,
	master: `${name}.wav`,
	gainDb: -CITY_HEADROOM_DB
}));
