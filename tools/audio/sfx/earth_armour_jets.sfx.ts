import {
	ARMOUR_JETS_LOOP_CLIP,
	ARMOUR_JUMP_CLIP_NAMES,
	ARMOUR_JUMP_HEADROOM_DB,
	ARMOUR_JUMP_TRIM
} from '../../../src/core/audio/armourJets';
import { blockAlignedFade, crossfadeLoop, mono } from '../loops';
import type { SfxLoop, SfxOneShot } from '../sfxEntry';

// The Cyclone armour's back jets gliding on Earth (#3449): David's own
// 1.50 s, 48 kHz stereo (redundant stereo), steady throughout, -15.6 LUFS,
// true peak -3.0 dBFS. Folded to mono and crossfaded over a block-aligned
// quarter second so the loop has no audible seam. core/audio/armourJets
// plays it while the armour glides at a sprint (#3393).
export const loops = [
	{
		name: ARMOUR_JETS_LOOP_CLIP.name,
		master: 'earth_armour_jets_loop.wav',
		make: (pcm) => {
			const one = mono(pcm);
			return crossfadeLoop(one, blockAlignedFade(one.channels[0]!.length, 0.25 * pcm.rate));
		}
	}
] satisfies readonly SfxLoop[];

// David's Cyclone armour jump on Earth (#3449): supplied as 44.1 kHz stereo Ogg
// (2.22 s, -10.2 LUFS, true peak -0.0 dBFS), decoded to float WAV by audio:add.
// Trimmed to ARMOUR_JUMP_TRIM to drop the 0.34 s lead-in click/silence so the
// kick lands on the jump press, and encoded ARMOUR_JUMP_HEADROOM_DB down for
// codec headroom. core/audio/armourJets plays it when leaving the ground.
export default ARMOUR_JUMP_CLIP_NAMES.map((name) => ({
	name,
	master: `${name}.wav`,
	gainDb: -ARMOUR_JUMP_HEADROOM_DB,
	trim: ARMOUR_JUMP_TRIM
})) satisfies readonly SfxOneShot[];
