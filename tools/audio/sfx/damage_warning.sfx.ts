import {
	DAMAGE_WARNING_CLIP,
	DAMAGE_WARNING_HEADROOM_DB
} from '../../../src/core/audio/damageWarning';
import type { SfxOneShot } from '../sfxEntry';

// David's damage warning (#1269): six one-second pulses, 6 s, -4.4 LUFS, true
// peak +0.2 dBFS, no silence to trim. Encoded DAMAGE_WARNING_HEADROOM_DB down;
// core/audio/damageWarning gives it back.
export default {
	name: DAMAGE_WARNING_CLIP.name,
	master: `${DAMAGE_WARNING_CLIP.name}.wav`,
	gainDb: -DAMAGE_WARNING_HEADROOM_DB
} satisfies SfxOneShot;
