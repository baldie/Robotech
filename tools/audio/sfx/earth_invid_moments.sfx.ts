import { blockAlignedFade, crossfadeLoop, mono, type Pcm } from '../loops';
import type { SfxLoop, SfxOneShot } from '../sfxEntry';

/** `pcm` from `from` to `to` (s), folded to mono, its last `fadeS` crossfaded into its first. */
function seamless(pcm: Pcm, fadeS: number, from = 0, to = Infinity): Pcm {
	const [all] = mono(pcm).channels as [Float32Array];
	const x = all.slice(Math.round(from * pcm.rate), Math.min(all.length, Math.round(to * pcm.rate)));
	return crossfadeLoop(
		{ rate: pcm.rate, channels: [x] },
		blockAlignedFade(x.length, fadeS * pcm.rate)
	);
}

// David's first six Invid sounds (#3956, his list on #3748), 48 kHz stereo WAV masters.
// Mono loops, since each is placed where its Invid is:
// - a Royal Command Battloid's engine: 3.480 s, faded in and out at its ends, so the
//   loop is its steady middle and lasts 2.560 s, cut where its two ends line up
//   (0.34-3.05 s, a 0.15 s crossfade): elsewhere the hum dips 4 dB at each turn;
// - a Shock Trooper digging: 3.080 s, whole, a 2.667 s loop.
export const loops = [
	{
		name: 'earth_battloid_engine_loop',
		master: 'earth_battloid_engine_loop.wav',
		make: (pcm) => seamless(pcm, 0.15, 0.34, 3.05)
	},
	{
		name: 'earth_trooper_dig_loop',
		master: 'earth_trooper_dig_loop.wav',
		make: (pcm) => seamless(pcm, 0.4)
	}
] satisfies readonly SfxLoop[];

// Auto-trimmed: the Battloid's missile pods opening (0.805 s of 1.480), an Enforcer or a
// Battloid destroyed (2.150 s of 2.560), and a Shock Trooper bursting out of the ground,
// two takes (2.335 s of 2.480, folded to mono; 2.870 s of 3.200, 3 dB down for AAC).
// The pods are one clack, nearly all peak: their spike is brought in under -4 dBFS, so the
// warning can play 4 dB louder than it came (as the disc's click, #993).
// core/audio/invidMoments levels and places them all.
export default [
	{
		name: 'earth_battloid_pods',
		master: 'earth_battloid_pods.wav',
		gainDb: 1,
		limit: { ceilingDb: -4, lookaheadS: 0.001, releaseS: 0.005 }
	},
	{ name: 'earth_invid_big_down', master: 'earth_invid_big_down.wav' },
	{ name: 'earth_trooper_burst_1', master: 'earth_trooper_burst_1.wav' },
	{ name: 'earth_trooper_burst_2', master: 'earth_trooper_burst_2.wav', gainDb: -3 }
] satisfies readonly SfxOneShot[];
