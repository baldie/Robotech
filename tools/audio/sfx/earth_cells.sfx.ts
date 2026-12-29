import { EARTH_CELL_THROW_HEADROOM_DB } from '../../../src/core/audio/earthCells';
import { blockAlignedFade, crossfadeLoop, mono } from '../loops';
import type { SfxLoop, SfxOneShot } from '../sfxEntry';

// Pouring Protoculture into the Cyclone's tank on Earth (#3457): David's
// own 3.000 s, 48 kHz stereo, -35.1 LUFS, peak -14.4 dBFS, continuous at
// both ends. Folded to mono (centred at the pilot's hands), then a
// block-aligned crossfade hides the seam. core/audio/earthCells levels it.
export const loops = [
	{
		name: 'earth_pour_loop',
		master: 'earth_pour_loop.wav',
		make: (pcm) => {
			const one = mono(pcm);
			return crossfadeLoop(one, blockAlignedFade(one.channels[0]!.length, 0.3 * pcm.rate));
		}
	}
] satisfies readonly SfxLoop[];

// David's Earth Protoculture canister & droplet sounds (#3457): all 48 kHz
// stereo WAV masters. Pickup and both throws fold to mono automatically;
// throw_2 peaks at 0.0 dBFS so it takes 3 dB of codec headroom; droplets has
// a stray 10 ms pop at 0.990 s after 200 ms of silence, so it trims at 0.78 s.
// core/audio/earthCells levels and routes every clip.
export default [
	{ name: 'earth_canister_pickup', master: 'earth_canister_pickup.wav' },
	{
		name: 'earth_droplets',
		master: 'earth_droplets.wav',
		trim: { from: 0, to: 0.78, fadeInS: 0.001, fadeOutS: 0.04 }
	},
	{ name: 'earth_canister_throw_1', master: 'earth_canister_throw_1.wav' },
	{
		name: 'earth_canister_throw_2',
		master: 'earth_canister_throw_2.wav',
		gainDb: -EARTH_CELL_THROW_HEADROOM_DB
	},
	{ name: 'earth_canister_crack_1', master: 'earth_canister_crack_1.wav' },
	{ name: 'earth_canister_crack_2', master: 'earth_canister_crack_2.wav' }
] satisfies readonly SfxOneShot[];
