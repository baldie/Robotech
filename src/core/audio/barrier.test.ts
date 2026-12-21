import { describe, expect, it } from 'vitest';
import {
	BARRIER_HIT_GAIN,
	BARRIER_HIT_GAP_S,
	BARRIER_MAX_DIST,
	BARRIER_REF_DIST,
	barrierHitDue,
	barrierHitGain
} from './barrier';

describe('barrierHitGain', () => {
	it('sits at full gain within the reference distance and tapers to zero at max distance', () => {
		expect(barrierHitGain(0)).toBe(BARRIER_HIT_GAIN);
		expect(barrierHitGain(BARRIER_REF_DIST)).toBe(BARRIER_HIT_GAIN);
		const mid = barrierHitGain((BARRIER_REF_DIST + BARRIER_MAX_DIST) / 2);
		expect(mid).toBeGreaterThan(0);
		expect(mid).toBeLessThan(BARRIER_HIT_GAIN);
		expect(barrierHitGain(BARRIER_MAX_DIST)).toBe(0);
		expect(barrierHitGain(BARRIER_MAX_DIST + 500)).toBe(0);
	});

	it('returns 0 for invalid or negative distances', () => {
		expect(barrierHitGain(-10)).toBe(0);
		expect(barrierHitGain(Number.NaN)).toBe(0);
		expect(barrierHitGain(Number.POSITIVE_INFINITY)).toBe(0);
	});
});

describe('barrierHitDue', () => {
	it('allows the first hit, rate-limits within BARRIER_HIT_GAP_S, and allows after', () => {
		expect(barrierHitDue(null, 0)).toBe(true);
		expect(barrierHitDue(1, 1 + BARRIER_HIT_GAP_S * 0.5)).toBe(false);
		expect(barrierHitDue(1, 1 + BARRIER_HIT_GAP_S)).toBe(true);
		// A clock reset (new context) lets the hit through.
		expect(barrierHitDue(5, 0.2)).toBe(true);
	});
});
