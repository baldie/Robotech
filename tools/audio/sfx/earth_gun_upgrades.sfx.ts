import type { SfxOneShot } from '../sfxEntry';

// David's Earth gun upgrade shots from Lunk's truck (#3469): hand blaster
// levels 1..3 (`earth_shot_level_1..3`, from `earth_shot_level_1.wav`,
// `earth_shot_level_2.ogg` decoded to 32-bit float WAV, `earth_shot_level_3.wav`)
// and Cyclone armour gun levels 1..3 (`earth_armour_shot_level_1..3`, from
// `earth_armor_shot_level_1.wav`, `earth_armor_shot_level_2.wav`,
// `earth_armor_shot_level_3.ogg` decoded to 32-bit float WAV).
//
// - `earth_shot_level_1` (0.880 s 48 kHz stereo): manual trim 0.000-0.740 s cuts
//   a -26 dBFS end-of-file pop at 0.87 s while keeping the full decay to -70 dBFS;
//   encoded 4 dB down because raw Vorbis peaked +1.99 dBFS and AAC +2.28 dBFS.
// - `earth_shot_level_2` (1.004 s 44.1 kHz, identical channels -> mono): manual
//   trim 0.260-1.004 s cuts 0.26 s of quiet -46 dBFS pre-noise and digital
//   silence before the shot onset at 0.28-0.30 s, fading the -19 dBFS tail;
//   encoded 3 dB down because raw Vorbis peaked +0.21 dBFS.
// - `earth_shot_level_3` (3.000 s 48 kHz stereo): auto-trimmed 0.000-2.225 s.
// - `earth_armour_shot_level_1` (1.760 s 48 kHz stereo): auto-trimmed 0.020-1.580 s.
// - `earth_armour_shot_level_2` (3.000 s 48 kHz -> mono): auto-trimmed 0.000-2.025 s.
// - `earth_armour_shot_level_3` (2.012 s 44.1 kHz -> mono): auto-trimmed
//   0.231-2.012 s, encoded 3 dB down because raw Vorbis peaked +0.71 dBFS.
export default [
	{
		name: 'earth_shot_level_1',
		master: 'earth_shot_level_1.wav',
		trim: { from: 0, to: 0.74, fadeInS: 0, fadeOutS: 0.04 },
		gainDb: -4
	},
	{
		name: 'earth_shot_level_2',
		master: 'earth_shot_level_2.wav',
		trim: { from: 0.26, to: 1.004, fadeInS: 0.005, fadeOutS: 0.035 },
		gainDb: -3
	},
	{
		name: 'earth_shot_level_3',
		master: 'earth_shot_level_3.wav'
	},
	{
		name: 'earth_armour_shot_level_1',
		master: 'earth_armour_shot_level_1.wav'
	},
	{
		name: 'earth_armour_shot_level_2',
		master: 'earth_armour_shot_level_2.wav'
	},
	{
		name: 'earth_armour_shot_level_3',
		master: 'earth_armour_shot_level_3.wav',
		gainDb: -3
	}
] satisfies readonly SfxOneShot[];
