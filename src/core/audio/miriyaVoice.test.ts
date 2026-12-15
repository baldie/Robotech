import { describe, expect, it } from 'vitest';
import { FILM_CLIPS, NEW_SFX, PREVIOUS_SFX, setClips } from './film';
import { chatterClip, MIRIYA_VOICE_CLIPS, pickMiriyaVoice, withMiriyaVoice } from './miriyaVoice';
import { EXPERIMENTS } from '../experiments';

describe("Miriya's voice (#1462)", () => {
	it('reads ?miriyavoice=a|b|c, and anything else is today', () => {
		expect(pickMiriyaVoice('?miriyavoice=a')).toBe('a');
		expect(pickMiriyaVoice('?miriyavoice=B')).toBe('b');
		expect(pickMiriyaVoice('?miriyavoice=c')).toBe('c');
		expect(pickMiriyaVoice('')).toBe('today');
		expect(pickMiriyaVoice('?miriyavoice=d')).toBe('today');
	});

	it('gives each voice its own clip, as long as the chatter so the call-outs line up', () => {
		expect(MIRIYA_VOICE_CLIPS).toEqual({
			today: 'zentradi_chatter',
			a: 'zentradi_chatter_miriya_a',
			b: 'zentradi_chatter_miriya_b',
			c: 'zentradi_chatter_miriya_c'
		});
		for (const clip of Object.values(MIRIYA_VOICE_CLIPS))
			expect(FILM_CLIPS[clip].seconds).toBe(FILM_CLIPS.zentradi_chatter.seconds);
	});

	it('voices the boss in the Queadluun-Rau with the pick', () => {
		expect(chatterClip('miriya', 'a')).toBe('zentradi_chatter_miriya_a');
		expect(chatterClip('miriya', 'b')).toBe('zentradi_chatter_miriya_b');
		expect(chatterClip('miriya', 'c')).toBe('zentradi_chatter_miriya_c');
		expect(chatterClip('miriya', 'today')).toBe('zentradi_chatter');
	});

	it('leaves the pods, the officers and the Armour boss on the chatter', () => {
		for (const model of ['regult', 'glaug', 'queadluun'] as const)
			for (const voice of ['today', 'a', 'b', 'c'] as const)
				expect(chatterClip(model, voice)).toBe('zentradi_chatter');
	});

	it('fetches the picked voice with the set, and only it', () => {
		const clips = setClips(withMiriyaVoice(NEW_SFX, 'b'));
		expect(clips).toContain('zentradi_chatter_miriya_b');
		expect(clips).toContain('zentradi_chatter');
		expect(clips).not.toContain('zentradi_chatter_miriya_a');
		expect(setClips(withMiriyaVoice(NEW_SFX, 'today'))).toEqual(setClips(NEW_SFX));
		// The chatter plays with either set (?newsfx=off too), so the voice does.
		expect(setClips(withMiriyaVoice(PREVIOUS_SFX, 'c'))).toContain('zentradi_chatter_miriya_c');
		// A set that plays no chatter still plays none.
		const silent = {
			...NEW_SFX,
			uses: { ...NEW_SFX.uses, foeChatter: { clips: [], lufs: -20 } }
		};
		expect(withMiriyaVoice(silent, 'b')).toBe(silent);
	});

	it('is a choice in the Experimental section, Today first', () => {
		const entry = EXPERIMENTS.find((e) => e.param === 'miriyavoice');
		expect(entry?.label).toBe("Miriya's voice");
		expect(entry?.issue).toBe(1462);
		expect(entry?.options.map((o) => o.value)).toEqual([null, 'a', 'b', 'c']);
	});
});
