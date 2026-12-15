/**
 * Miriya's voice (#1462): the final boss in Miriya's Queadluun-Rau calls out
 * in one of three female takes on the Zentradi chatter, picked in Options >
 * Experimental > Miriya's voice. Stub: not yet wired.
 */
import type { FoeModelId } from '../foes/pods';
import type { FilmClip, FilmSet } from './film';

/** Which voice the boss calls out in: today's chatter, or one of the three. */
export type MiriyaVoice = 'today' | 'a' | 'b' | 'c';

/** The clip each voice plays. */
export const MIRIYA_VOICE_CLIPS: Readonly<Record<MiriyaVoice, FilmClip>> = {
	today: 'zentradi_chatter',
	a: 'zentradi_chatter',
	b: 'zentradi_chatter',
	c: 'zentradi_chatter'
};

/** Reads `?miriyavoice=a|b|c`; anything else is today's chatter. */
export function pickMiriyaVoice(_search: string): MiriyaVoice {
	return 'today';
}

/** The chatter clip a foe wearing `model` calls out in, with `voice` picked. */
export function chatterClip(_model: FoeModelId, _voice: MiriyaVoice): FilmClip {
	return 'zentradi_chatter';
}

/** `set` with `voice`'s clip among its chatter, so it is fetched. */
export function withMiriyaVoice(set: FilmSet, _voice: MiriyaVoice): FilmSet {
	return set;
}
