import { describe, expect, it } from 'vitest';
import { CITY_LOOK } from './looks';

describe('the city look: deep haze (#335, kept by David)', () => {
	it('starts close, builds far, tints cool and pale, and fades the ink before the far end', () => {
		const [near, far, amount] = CITY_LOOK.hazeRange;
		expect(near).toBeLessThan(150);
		expect(far).toBeGreaterThan(near);
		expect(amount).toBeGreaterThan(0.8);
		const [r, g, b] = CITY_LOOK.haze;
		expect(b).toBeGreaterThan(g);
		expect(g).toBeGreaterThan(r);
		expect(Math.min(r, g, b)).toBeGreaterThan(0.7);
		expect(CITY_LOOK.inkFade).toBeLessThan(far);
	});
});
