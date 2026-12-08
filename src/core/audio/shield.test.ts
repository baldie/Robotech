import { describe, expect, it } from 'vitest';
import { SHIELD_HIT_GAIN, shieldHitGain } from './shield';

describe('the shield hit sound (#190)', () => {
	it('plays a full-strength hit at the trim, and a glancing one softer but still heard', () => {
		expect(shieldHitGain(1)).toBeCloseTo(SHIELD_HIT_GAIN, 9);
		expect(shieldHitGain(0.35)).toBeLessThan(shieldHitGain(1));
		expect(shieldHitGain(0.35)).toBeGreaterThan(SHIELD_HIT_GAIN * 0.3);
	});

	it('never boosts past the trim, and is silent at no strength', () => {
		expect(shieldHitGain(5)).toBeCloseTo(SHIELD_HIT_GAIN, 9);
		expect(shieldHitGain(0)).toBe(0);
		expect(shieldHitGain(-1)).toBe(0);
	});

	it('stays under the catapult, so it sits with the engine rather than over it', () => {
		expect(SHIELD_HIT_GAIN).toBeLessThanOrEqual(0.6);
	});
});
