import type { SfxOneShot } from '../sfxEntry';

// David's Flowers of Life sounds on Earth (#3459): brushing through vines (three takes)
// and pulling at a pod (two takes); 48 kHz stereo masters (brush_1 and brush_2 fold to
// mono under ENCODE_DEFAULT, brush_3 and pull_1/2 stay stereo). Auto-trimmed:
//   brush_1: 1.880 s (0.000-1.880 of 2.080), -36.3 LUFS mono (-33.3 stereo), peak -21.4 dBFS
//   brush_2: 0.820 s (0.000-0.820 of 1.000), -26.7 LUFS mono (-23.7 stereo), peak -6.8 dBFS
//   brush_3: 0.920 s (0.075-0.995 of 1.000), -29.8 LUFS stereo, peak -13.5 dBFS
//   pull_1:  1.690 s (0.345-2.035 of 2.200), -30.1 LUFS stereo, peak -6.3 dBFS (AAC -4.6)
//   pull_2:  0.870 s (0.010-0.880 of 0.880), encoded -3 dB for AAC headroom (master peaked +0.32 dBFS on AAC),
//            -24.2 LUFS stereo, peak -5.5 dBFS (AAC -2.9). core/audio/flowers levels each.
export default [
	{ name: 'earth_flower_brush_1', master: 'earth_flower_brush_1.wav' },
	{ name: 'earth_flower_brush_2', master: 'earth_flower_brush_2.wav' },
	{ name: 'earth_flower_brush_3', master: 'earth_flower_brush_3.wav' },
	{ name: 'earth_flower_pull_1', master: 'earth_flower_pull_1.wav' },
	{ name: 'earth_flower_pull_2', master: 'earth_flower_pull_2.wav', gainDb: -3 }
] satisfies readonly SfxOneShot[];
