import { describe, expect, it } from 'vitest';
import {
	SUIT_BUTTON_CLIP,
	SUIT_BUTTON_HEADROOM_DB,
	SUIT_BUTTON_LUFS,
	suitButtonGain
} from './suitButton';

describe('the suit radar button (#1158)', () => {
	const gainDb = () => 20 * Math.log10(suitButtonGain());

	it('lands the file at its level, the headroom given back', () => {
		const at = SUIT_BUTTON_CLIP.lufs - SUIT_BUTTON_HEADROOM_DB + gainDb();
		expect(at).toBeCloseTo(SUIT_BUTTON_LUFS, 6);
	});

	it('stays under the engine and never past full scale', () => {
		expect(SUIT_BUTTON_LUFS).toBeLessThan(-16);
		expect(SUIT_BUTTON_CLIP.peakDb - SUIT_BUTTON_HEADROOM_DB + gainDb()).toBeLessThan(0);
	});
});
