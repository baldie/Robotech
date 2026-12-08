import { describe, expect, it } from 'vitest';
import {
	BLOOMS,
	CLOUD_LUMA,
	DEFAULT_BLOOM,
	HIGH_RES_HEIGHT,
	bestBlurKernel,
	bloomKernel,
	bloomScale,
	bloomThreshold,
	blurTaps,
	pickBloom
} from './looks';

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
	const heights = [0, 10, 240, 480, 600, 720, 768, 900, 1000, 1080, 1200, 1440, 1600, 2160, 2880];

	it('scales the blur with the render height, so the glow is about the same size on any screen', () => {
		for (const look of [BLOOMS.a, BLOOMS.b]) {
			for (const height of heights.filter((h) => h >= 480)) {
				const scale = bloomScale(look, height);
				// Within one best-kernel step (4 blur texels) of the exact fraction.
				expect(Math.abs(bloomKernel(look, height) - look.kernel * height)).toBeLessThanOrEqual(
					2 / scale + 1
				);
			}
		}
	});

	it('never drops below a few pixels on a tiny canvas', () => {
		expect(bloomKernel(BLOOMS.a, 0)).toBeGreaterThanOrEqual(4);
		expect(bloomKernel(BLOOMS.a, 10)).toBeGreaterThanOrEqual(4);
	});

	it("hands Babylon one of its best kernels, so a resize can't ask for a kernel it would round away (#206)", () => {
		for (const look of [BLOOMS.a, BLOOMS.b]) {
			for (const height of heights) {
				const texels = bloomKernel(look, height) * bloomScale(look, height);
				expect(Number.isInteger(texels)).toBe(true);
				// 4n+1, or Babylon's floor of 3 on a tiny canvas.
				if (height >= 240) expect((texels - 1) % 4).toBe(0);
				expect(bestBlurKernel(texels)).toBe(texels);
			}
		}
	});

	it('maps a range of heights to one value, so small resizes leave the blur alone', () => {
		const kernels = new Set();
		for (let height = 700; height <= 740; height++) kernels.add(bloomKernel(BLOOMS.b, height));
		expect(kernels.size).toBeLessThanOrEqual(2);
	});

	it('compiles the same blur at 720p and 1080p as before #206, so the look does not shift', () => {
		// Babylon's own rounding of round(fraction × height) × scale, measured on main.
		const before = { a: { 720: 17, 1080: 25 }, b: { 720: 29, 1080: 41 } } as const;
		for (const look of [BLOOMS.a, BLOOMS.b]) {
			for (const height of [720, 1080] as const) {
				expect(bloomKernel(look, height) * look.scale).toBe(before[look.id][height]);
			}
		}
	});
});

describe('bloomScale', () => {
	it("keeps the look's scale up to 1440p", () => {
		for (const look of [BLOOMS.a, BLOOMS.b]) {
			for (const height of [480, 720, 1080, HIGH_RES_HEIGHT]) {
				expect(bloomScale(look, height)).toBe(look.scale);
			}
		}
	});

	it('halves it above, so a 4K frame pays about the 1080p blur (#206)', () => {
		for (const look of [BLOOMS.a, BLOOMS.b]) {
			expect(bloomScale(look, 2160)).toBe(look.scale / 2);
			const taps = (h: number) => blurTaps(bloomKernel(look, h) * bloomScale(look, h));
			const texels = (h: number) => (h * bloomScale(look, h)) ** 2;
			expect(taps(2160)).toBeLessThanOrEqual(taps(1080));
			expect(texels(2160) * taps(2160)).toBeLessThanOrEqual(texels(1080) * taps(1080));
		}
	});

	it('keeps the glow the same size either side of the switch', () => {
		for (const look of [BLOOMS.a, BLOOMS.b]) {
			const below = bloomKernel(look, 1441, look.scale);
			const above = bloomKernel(look, 1441);
			expect(Math.abs(above - below) / below).toBeLessThan(0.1);
		}
	});
});

describe('blurTaps', () => {
	it('counts the linear-sampled reads of a best kernel', () => {
		expect(blurTaps(41)).toBe(21);
		expect(blurTaps(85)).toBe(43);
		expect(blurTaps(5)).toBe(3);
	});
});
