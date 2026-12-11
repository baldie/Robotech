import { describe, expect, it } from 'vitest';
import { cascadesSampled } from './cascadeCull';

describe('cascadesSampled', () => {
	const far = [100, 1000, 13000];
	const lengths = [99, 900, 12000];
	it('keeps only the first cascade while every receiver is short of its blend band', () => {
		expect(cascadesSampled(far, lengths, 0.08, 20)).toBe(1);
		expect(cascadesSampled(far, lengths, 0.08, -Infinity)).toBe(1);
	});
	it('keeps the next cascade once a receiver reaches into the blend band before it', () => {
		// 100 - 99 * 0.08 = 92.08: a receiver at 93 m blends into cascade 1.
		expect(cascadesSampled(far, lengths, 0.08, 92)).toBe(1);
		expect(cascadesSampled(far, lengths, 0.08, 93)).toBe(2);
		expect(cascadesSampled(far, lengths, 0.08, 500)).toBe(2);
		expect(cascadesSampled(far, lengths, 0.08, 928)).toBe(2);
	});
	it('keeps them all for a receiver in the last', () => {
		expect(cascadesSampled(far, lengths, 0.08, 929)).toBe(3);
		expect(cascadesSampled(far, lengths, 0.08, 5000)).toBe(3);
	});
});
