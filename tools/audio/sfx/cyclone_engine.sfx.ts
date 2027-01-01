import { CYCLONE_LOOPS } from '../../../src/core/audio/cycloneEngine';
import { blockAlignedFade, crossfadeLoop } from '../loops';
import type { SfxLoop, SfxOneShot } from '../sfxEntry';

// The Cyclone's engine on Earth (#4284): David's own five files, 48 kHz stereo,
// made with ElevenLabs. The idle (10.0 s, -12.6 LUFS), ride (10.1 s, -10.3) and
// boost (6.0 s, -8.7) are steady throughout, so each is crossfaded over its last
// second and loops with no join; 3 dB down, as the boost peaks at -0.1 dBFS.
// core/audio/cycloneEngine blends them by speed and throttle.
export const loops = CYCLONE_LOOPS.map((name) => ({
	name,
	master: `${name}.wav`,
	gainDb: -3,
	make: (pcm) => crossfadeLoop(pcm, blockAlignedFade(pcm.channels[0]!.length, pcm.rate))
})) satisfies readonly SfxLoop[];

// Getting on (2.0 s, -11.0 LUFS) and pulling away hard (2.0 s, -7.5): whole, 4 dB
// down, as both masters peak at full scale.
export default (['cyclone_start', 'cyclone_rev'] as const).map((name) => ({
	name,
	master: `${name}.wav`,
	gainDb: -4
})) satisfies readonly SfxOneShot[];
