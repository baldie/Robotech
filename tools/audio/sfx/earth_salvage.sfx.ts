import { blockAlignedFade, crossfadeLoop, mono } from '../loops';
import type { SfxLoop, SfxOneShot } from '../sfxEntry';

// Working a wreck loose on Earth (#3465): David's two 48 kHz stereo WAV
// masters (5.000 s and 6.000 s). Folded to mono (centred at the pilot's hands,
// even while looking around mid-salvage), then crossfaded over a block-aligned
// stretch so the wrap is seamless and loop_2's quiet 0.195 s lead-in is filled
// by its active tail. core/audio/scrap levels and rotates both.
export const loops = [
	{
		name: 'earth_salvage_loop_1',
		master: 'earth_salvage_loop_1.wav',
		make: (pcm) => {
			const one = mono(pcm);
			return crossfadeLoop(one, blockAlignedFade(one.channels[0]!.length, 0.3 * pcm.rate));
		}
	},
	{
		name: 'earth_salvage_loop_2',
		master: 'earth_salvage_loop_2.wav',
		make: (pcm) => {
			const one = mono(pcm);
			return crossfadeLoop(one, blockAlignedFade(one.channels[0]!.length, 0.4 * pcm.rate));
		}
	}
] satisfies readonly SfxLoop[];

// Parts coming free and scrap caught in the bag on Earth (#3465): David's 48 kHz
// stereo WAV masters (1.000 s each). Auto-trimmed; earth_salvage_done_4's master
// peaks at +0.3 dBFS true peak (overshooting +2.32 dBFS on AAC), so it takes 4 dB
// of codec headroom. earth_scrap_pickup folds to mono under ENCODE_DEFAULT.
// core/audio/scrap levels and rotates the takes.
export default [
	{ name: 'earth_salvage_done_2', master: 'earth_salvage_done_2.wav' },
	{ name: 'earth_salvage_done_3', master: 'earth_salvage_done_3.wav' },
	{ name: 'earth_salvage_done_4', master: 'earth_salvage_done_4.wav', gainDb: -4 },
	{ name: 'earth_scrap_pickup', master: 'earth_scrap_pickup.wav' }
] satisfies readonly SfxOneShot[];
