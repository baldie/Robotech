import { DRIVE_CLIP_NAMES, DRIVE_HEADROOM_DB } from '../../../src/core/audio/drive';
import type { SfxOneShot } from '../sfxEntry';

// David's car sounds for drivable cars (#810), ElevenLabs, his 2026-12-12
// files, all 48 kHz stereo, 0.6 to 3 s, -5.5 to -30.2 LUFS as supplied,
// several at full scale (car_door_slam, car_ignition_2, the fails and the
// scrapes; bus_air_brakes, not used: no bus drives). Each is encoded
// DRIVE_HEADROOM_DB down; core/audio/drive gives it back and evens their levels.
export default DRIVE_CLIP_NAMES.map((name): SfxOneShot => ({
	name,
	master: `${name}.wav`,
	gainDb: -DRIVE_HEADROOM_DB
}));
