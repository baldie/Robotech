/**
 * Miriya's voice (#1462, David on 2026-12-14: "make miriya's alien_chatter
 * sound female ... provide me with 3 different options"): the final boss in
 * Miriya's Queadluun-Rau (core/foes/pods FOE_LOOKS.miriya) calls out in one
 * of three female takes on David's Zentradi chatter, picked in Options >
 * Experimental > Miriya's voice. Each is zentradi_chatter pitch-shifted with
 * ffmpeg (tools/audio/sfx-loops), the same length with the same call-outs at
 * the same times, so CHATTER_TAKES seek into each alike. Nobody else's voice
 * changes: the pods, the officers and the boss in the Female Power Armor
 * (`?boss=armour`) keep zentradi_chatter. Taste call (taste:audio), on its card.
 */
import type { FoeModelId } from '../foes/pods';
import type { FilmClip, FilmSet } from './film';

/** Which voice the boss calls out in: today's chatter, or one of the three. */
export type MiriyaVoice = 'today' | 'a' | 'b' | 'c';

/**
 * The clip each voice plays. A: +4 semitones, formants kept (pitch only).
 * B: +5, formants raised 3 (a lighter speaker, not a sped-up man). C: A
 * through a light radio band-pass, to sit with the comms.
 */
export const MIRIYA_VOICE_CLIPS: Readonly<Record<MiriyaVoice, FilmClip>> = {
	today: 'zentradi_chatter',
	a: 'zentradi_chatter_miriya_a',
	b: 'zentradi_chatter_miriya_b',
	c: 'zentradi_chatter_miriya_c'
};

/** The model that speaks in Miriya's voice: the final boss in her Queadluun-Rau. */
const MIRIYA: FoeModelId = 'miriya';

/**
 * Reads `?miriyavoice=a|b|c` (Options > Experimental > Miriya's voice);
 * anything else is today's chatter. A `view` switch: it changes only what is
 * heard, never what happens.
 */
export function pickMiriyaVoice(search: string): MiriyaVoice {
	const raw = new URLSearchParams(search).get('miriyavoice')?.trim().toLowerCase();
	return raw === 'a' || raw === 'b' || raw === 'c' ? raw : 'today';
}

/** The chatter clip a foe wearing `model` calls out in, with `voice` picked. */
export function chatterClip(model: FoeModelId, voice: MiriyaVoice): FilmClip {
	return model === MIRIYA ? MIRIYA_VOICE_CLIPS[voice] : MIRIYA_VOICE_CLIPS.today;
}

/**
 * `set` with `voice`'s clip among its chatter, so the film sound fetches it
 * (core/audio/film setClips); only the picked one, and none in a set that
 * plays no chatter. (`?newsfx=off` still plays it: the chatter is in both sets.)
 */
export function withMiriyaVoice(set: FilmSet, voice: MiriyaVoice): FilmSet {
	const chatter = set.uses.foeChatter;
	const clip = MIRIYA_VOICE_CLIPS[voice];
	if (!chatter.clips.length || chatter.clips.includes(clip)) return set;
	return {
		...set,
		uses: { ...set.uses, foeChatter: { ...chatter, clips: [...chatter.clips, clip] } }
	};
}
