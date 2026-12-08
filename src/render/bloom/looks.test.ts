import { describe, expect, it } from 'vitest';
import { BLOOMS, CLOUD_LUMA, DEFAULT_BLOOM, bloomKernel, bloomThreshold, pickBloom } from './looks';

describe('pickBloom', () => {
	it('reads each candidate from ?bloom=, and off as none', () => {
		expect(pickBloom('?bloom=a', false)?.id).toBe('a');
		expect(pickBloom('?bloom=b', false)?.id).toBe('b');
		expect(pickBloom('?bloom=off', false)).toBeNull();
	});

	it('tolerates case, whitespace and other parameters', () => {
		expect(pickBloom('?light=a&bloom=B', false)?.id).toBe('b');
		expect(pickBloom('?bloom=%20OFF%20', false)).toBeNull();
	});

	it('falls back to the default for missing or unknown values', () => {
		for (const search of ['', '?', '?bloom=', '?bloom=z', '?bloom=toString', '?bloom=__proto__']) {
			expect(pickBloom(search, false)).toBe(BLOOMS[DEFAULT_BLOOM]);
		}
	});

	it('ships a candidate as the default, not off', () => {
		expect(pickBloom('', false)).not.toBeNull();
	});

	it('skips bloom on low-power devices unless the URL asks for it', () => {
		expect(pickBloom('', true)).toBeNull();
		expect(pickBloom('?bloom=z', true)).toBeNull();
		expect(pickBloom('?bloom=a', true)?.id).toBe('a');
		expect(pickBloom('?bloom=off', true)).toBeNull();
	});
});

describe('BLOOMS', () => {
	it('makes b stronger than a: a lower threshold, more weight, a wider blur', () => {
		const { a, b } = BLOOMS;
		expect(b.threshold).toBeLessThan(a.threshold);
		expect(b.weight).toBeGreaterThan(a.weight);
		expect(b.kernel).toBeGreaterThan(a.kernel);
	});

	it('keeps the threshold above the sunlit clouds, so only highlights bloom', () => {
		for (const look of [BLOOMS.a, BLOOMS.b]) {
			expect(look.threshold).toBeGreaterThan(CLOUD_LUMA);
			expect(look.threshold).toBeLessThan(1);
			expect(look.weight).toBeGreaterThan(0);
			expect(look.weight).toBeLessThanOrEqual(3);
		}
	});
});

describe('bloomThreshold', () => {
	it("undoes the 1/2.2 power Babylon's highlight pass applies", () => {
		for (const look of [BLOOMS.a, BLOOMS.b]) {
			expect(bloomThreshold(look) ** (1 / 2.2)).toBeCloseTo(look.threshold, 6);
			expect(bloomThreshold(look)).toBeLessThan(look.threshold);
		}
	});
});

describe('bloomKernel', () => {
	it('scales the blur with the render height, so the glow is the same size on any screen', () => {
		const look = BLOOMS.a;
		expect(bloomKernel(look, 1440)).toBe(2 * bloomKernel(look, 720));
		expect(bloomKernel(look, 720)).toBe(Math.round(look.kernel * 720));
	});

	it('never drops below a few pixels on a tiny canvas', () => {
		expect(bloomKernel(BLOOMS.a, 0)).toBeGreaterThanOrEqual(4);
		expect(bloomKernel(BLOOMS.a, 10)).toBeGreaterThanOrEqual(4);
	});
});
