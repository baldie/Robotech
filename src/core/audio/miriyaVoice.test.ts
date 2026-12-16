import { describe, expect, it } from 'vitest';
import { FILM_CLIPS, NEW_SFX, PREVIOUS_SFX, pickFilmSet, setClips } from './film';
import { chatterClip, MIRIYA_VOICE_CLIP } from './miriyaVoice';
import { EXPERIMENTS } from '../experiments';

describe("Miriya's voice (#1462, card #1568: B)", () => {
	it('is B, as long as the chatter so the call-outs line up', () => {
		expect(MIRIYA_VOICE_CLIP).toBe('zentradi_chatter_miriya_b');
		expect(FILM_CLIPS[MIRIYA_VOICE_CLIP].seconds).toBe(FILM_CLIPS.zentradi_chatter_low.seconds);
	});

	it('voices the boss in the Queadluun-Rau and nobody else', () => {
		expect(chatterClip('miriya')).toBe('zentradi_chatter_miriya_b');
		for (const model of ['regult', 'glaug', 'queadluun'] as const)
			expect(chatterClip(model)).toBe('zentradi_chatter_low');
	});

	it('is fetched with the chatter in either set, and no other voice', () => {
		for (const set of [NEW_SFX, PREVIOUS_SFX]) {
			const clips = setClips(set);
			expect(clips).toContain('zentradi_chatter_miriya_b');
			expect(clips).toContain('zentradi_chatter_low');
			expect(clips).not.toContain('zentradi_chatter_miriya_a');
			expect(clips).not.toContain('zentradi_chatter_miriya_c');
		}
		expect(setClips(pickFilmSet(''))).toContain('zentradi_chatter_miriya_b');
	});

	it('is no longer an Experimental entry', () => {
		expect(EXPERIMENTS.find((e) => e.param === 'miriyavoice')).toBeUndefined();
	});
});
