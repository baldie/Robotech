/**
 * Miriya's voice (#1462, David on 2026-12-14: "make miriya's alien_chatter
 * sound female"; card #1568 decided B): the final boss in Miriya's
 * Queadluun-Rau (core/foes/pods FOE_LOOKS.miriya) calls out in zentradi_chatter
 * pitch-shifted +5 semitones with the formants raised 3 (a lighter speaker, not
 * a sped-up man), made with ffmpeg (tools/audio/sfx-loops). It is the same
 * length with the same call-outs at the same times, so CHATTER_TAKES seek into
 * it alike. Nobody else's voice changes: the pods, the officers and the power
 * armour call out in zentradi_chatter_low (#1588), lower and darker.
 */
import type { FoeModelId } from '../foes/pods';
import type { FilmClip } from './film';

/** The clip Miriya calls out in. */
export const MIRIYA_VOICE_CLIP = 'zentradi_chatter_miriya_b' as const satisfies FilmClip;

/** The model that speaks in Miriya's voice: the final boss in her Queadluun-Rau. */
const MIRIYA: FoeModelId = 'miriya';

/** The chatter clip a foe wearing `model` calls out in. */
export function chatterClip(model: FoeModelId): FilmClip {
	return model === MIRIYA ? MIRIYA_VOICE_CLIP : 'zentradi_chatter_low';
}
