import { describe, expect, it } from 'vitest';
import { LOOKS } from './looks';
import { BAND_NORMAL, BAND_SIGMA, generateStars } from './starfield';

const bandLatitude = (d: Float32Array, i: number) =>
	Math.asin(
		d[i * 3]! * BAND_NORMAL[0] + d[i * 3 + 1]! * BAND_NORMAL[1] + d[i * 3 + 2]! * BAND_NORMAL[2]
	);

describe('generateStars', () => {
	it('makes the look’s number of stars, on the unit sphere, in range', () => {
		for (const look of Object.values(LOOKS)) {
			const field = generateStars(look);
			expect(field.brightness.length).toBe(look.count);
			expect(field.directions.length).toBe(look.count * 3);
			expect(field.colors.length).toBe(look.count * 3);
			for (let i = 0; i < look.count; i++) {
				const d = field.directions;
				expect(Math.hypot(d[i * 3]!, d[i * 3 + 1]!, d[i * 3 + 2]!)).toBeCloseTo(1, 5);
				expect(field.brightness[i]).toBeGreaterThanOrEqual(0);
				expect(field.brightness[i]).toBeLessThanOrEqual(1);
			}
			for (const c of field.colors) {
				expect(c).toBeGreaterThan(0.5);
				expect(c).toBeLessThanOrEqual(1);
			}
		}
	});

	it('is reproducible for a seed and differs across seeds', () => {
		const a = generateStars(LOOKS.b, 11),
			b = generateStars(LOOKS.b, 11),
			c = generateStars(LOOKS.b, 12);
		expect(a.directions).toEqual(b.directions);
		expect(a.brightness).toEqual(b.brightness);
		expect(a.directions).not.toEqual(c.directions);
	});

	it('is mostly faint stars with a few bright ones, like the real sky', () => {
		const { brightness } = generateStars(LOOKS.a);
		const share = (lo: number) => brightness.filter((b) => b >= lo).length / brightness.length;
		expect(share(0.25)).toBeLessThan(0.15);
		expect(share(0.8)).toBeGreaterThan(0);
		expect(share(0.8)).toBeLessThan(0.01);
	});

	it('pulls the band share of stars toward the galactic plane', () => {
		const near = (look: typeof LOOKS.a) => {
			const field = generateStars(look);
			let n = 0;
			for (let i = 0; i < look.count; i++)
				if (Math.abs(bandLatitude(field.directions, i)) < BAND_SIGMA) n++;
			return n / look.count;
		};
		// Uniform stars: sin(0.16) of the sphere, about 16%.
		expect(near(LOOKS.a)).toBeCloseTo(Math.sin(BAND_SIGMA), 1);
		// Plus 45% drawn from the band, about 68% of which land within one sigma.
		expect(near(LOOKS.b)).toBeGreaterThan(0.35);
	});

	it('leans colours from white by the look’s tint', () => {
		const spread = (look: typeof LOOKS.a) => {
			const { colors } = generateStars(look);
			return Math.min(...colors);
		};
		expect(spread(LOOKS.a)).toBeLessThan(spread(LOOKS.c));
	});
});
