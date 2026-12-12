import { describe, expect, it } from 'vitest';
import {
	EMPTY_MISSILES_CLIP,
	EMPTY_MISSILES_HEADROOM_DB,
	EMPTY_MISSILES_LUFS,
	emptyMissilesGain
} from './emptyMissiles';

describe('the out-of-missiles click (#989)', () => {
	const gainDb = () => 20 * Math.log10(emptyMissilesGain());

	it('lands the file at its level, the headroom given back', () => {
		const at = EMPTY_MISSILES_CLIP.lufs - EMPTY_MISSILES_HEADROOM_DB + gainDb();
		expect(at).toBeCloseTo(EMPTY_MISSILES_LUFS, 6);
	});

	it('stays under the engine and never past full scale', () => {
		expect(EMPTY_MISSILES_LUFS).toBeLessThan(-16);
		expect(EMPTY_MISSILES_CLIP.peakDb - EMPTY_MISSILES_HEADROOM_DB + gainDb()).toBeLessThan(0);
	});
});
