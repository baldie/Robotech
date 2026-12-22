import { describe, expect, it } from 'vitest';
import {
	pickShieldSfx,
	SHIELD_HIT_GAIN,
	SHIELD_HIT_GAP_S,
	shieldAbsorbed,
	shieldHitDue,
	shieldHitGain
} from './shield';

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

describe("David's shield hit (#720)", () => {
	it('sounds only when the shield absorbs the hit, never when the hull takes it', () => {
		expect(shieldAbsorbed({ down: false })).toBe(true);
		expect(shieldAbsorbed({ down: true })).toBe(false);
	});

	it('lets the first hit through, and drops one within the gap of the last', () => {
		expect(shieldHitDue(null, 0)).toBe(true);
		expect(shieldHitDue(1, 1)).toBe(false);
		expect(shieldHitDue(1, 1 + 1 / 60)).toBe(false);
		expect(shieldHitDue(1, 1 + SHIELD_HIT_GAP_S / 2)).toBe(false);
		expect(shieldHitDue(1, 1 + SHIELD_HIT_GAP_S)).toBe(true);
		expect(shieldHitDue(1, 2)).toBe(true);
	});

	it('sounds at most a handful of times a second under fire on every fixed step', () => {
		let last: number | null = null;
		let played = 0;
		for (let step = 0; step < 60; step++) {
			const now = step / 60;
			if (shieldHitDue(last, now)) {
				last = now;
				played++;
			}
		}
		expect(played).toBeGreaterThan(5);
		expect(played).toBeLessThanOrEqual(Math.ceil(1 / SHIELD_HIT_GAP_S));
	});

	it('lets a hit through when the clock went back (a new context)', () => {
		expect(shieldHitDue(5, 0.01)).toBe(true);
	});

	it('is on by default and off only with ?shieldsfx=off', () => {
		expect(pickShieldSfx('')).toBe(true);
		expect(pickShieldSfx('?shieldsfx=on')).toBe(true);
		expect(pickShieldSfx('?shield=off')).toBe(true);
		expect(pickShieldSfx('?shieldsfx=off')).toBe(false);
		expect(pickShieldSfx('?intro=0&shieldsfx=OFF')).toBe(false);
		expect(pickShieldSfx('?shieldsfx=0')).toBe(false);
	});
});
