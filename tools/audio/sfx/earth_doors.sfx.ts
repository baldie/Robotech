import { EARTH_DOOR_CLIP_NAMES, EARTH_DOOR_HEADROOM_DB } from '../../../src/core/audio/earthDoors';
import type { SfxOneShot } from '../sfxEntry';

// David's Earth garage door and Lunk's truck tailgate sounds (#3460): 48 kHz
// stereo masters (3.00 s, 0.88 s, 3.00 s), auto-trimmed to 2.250 s (stereo,
// -21.3 LUFS, peak -5.4 dBFS), 0.710 s (mono, -21.7 LUFS, peak -3.1 dBFS),
// and 2.665 s (mono, -24.0 LUFS, peak -5.4 dBFS), encoded
// EARTH_DOOR_HEADROOM_DB down for codec headroom (earth_tailgate_down's raw
// master peaks at +0.2 dBFS); core/audio/earthDoors levels them.
export default EARTH_DOOR_CLIP_NAMES.map((name): SfxOneShot => ({
	name,
	master: `${name}.wav`,
	gainDb: -EARTH_DOOR_HEADROOM_DB
}));
