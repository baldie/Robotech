import { EARTH_BED_CLIP } from '../../../src/core/audio/earthBed';
import { blockAlignedFade, crossfadeLoop } from '../loops';
import type { SfxLoop } from '../sfxEntry';

// The Earth biome's background bed (#3689, #3368 A): David's own 15.00 s,
// 48 kHz wide stereo recording (correlation -0.08, side/mid +0.65 dB),
// -38.9 LUFS, LRA 4.0 LU, true peak -26.1 dBFS, steady at both ends (-39 dB).
// Kept in stereo so the open-air Earth ambience keeps its width; a 2 s
// block-aligned crossfade hides the seam into a 12.992 s seamless loop
// (Ogg -39.6 LUFS / seam 0.45, M4A -39.4 LUFS / seam 0.61). Needs no
// headroom cut (peaks well under 0 dBFS).
export const loops = [
	{
		name: EARTH_BED_CLIP.name,
		master: 'earth_ambiance_loop.wav',
		make: (pcm) => crossfadeLoop(pcm, blockAlignedFade(pcm.channels[0]!.length, 2 * pcm.rate))
	}
] satisfies readonly SfxLoop[];
