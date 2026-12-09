import { describe, expect, it } from 'vitest';
import { CITY_LOOK, CITY_LOOK_HAZY, cityLook } from './looks';

describe('the city look with deeper haze (#335)', () => {
	it('is today exactly when the toggle is off', () => {
		expect(cityLook(false)).toBe(CITY_LOOK);
	});

	it('starts closer, builds further, tints cool and pale, and fades the ink in step', () => {
		const [near, far, amount] = CITY_LOOK_HAZY.hazeRange;
		expect(near).toBeLessThan(CITY_LOOK.hazeRange[0]);
		expect(far).toBeLessThan(CITY_LOOK.hazeRange[1]);
		expect(amount).toBeGreaterThan(CITY_LOOK.hazeRange[2]);
		const [r, g, b] = CITY_LOOK_HAZY.haze;
		expect(b).toBeGreaterThan(g);
		expect(g).toBeGreaterThan(r);
		expect(Math.min(r, g, b)).toBeGreaterThan(0.7);
		expect(CITY_LOOK_HAZY.inkFade).toBeLessThan(CITY_LOOK.inkFade);
		// Everything else is the one look.
		expect({ ...CITY_LOOK_HAZY, haze: 0, hazeRange: 0, inkFade: 0 }).toEqual({
			...CITY_LOOK,
			haze: 0,
			hazeRange: 0,
			inkFade: 0
		});
	});
});
