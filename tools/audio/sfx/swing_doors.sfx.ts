import { SWING_DOOR_CLIP_NAMES } from '../../../src/core/audio/swingDoors';
import type { SfxOneShot } from '../sfxEntry';

// David's Earth wooden door sounds (#3456): 48 kHz stereo masters, auto-trimmed to
// 0.890 s (earth_door_open, 1.000 s master, peak -4.8 dBFS) and 0.685 s
// (earth_door_close, 0.8065 s master, peak -7.4 dBFS); core/audio/swingDoors levels them.
export default SWING_DOOR_CLIP_NAMES.map((name): SfxOneShot => ({
	name,
	master: `${name}.wav`
}));
