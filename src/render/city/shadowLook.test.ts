import { describe, expect, it } from 'vitest';
import { pickCelShadows, shadowTone } from './shadowLook';
import { CITY_LOOK } from './looks';
import { SHADOW_DECL, SHADOW_UNIFORMS } from './shadowShader';

describe('shadow look (#2247)', () => {
	it('ships the cel blue tint (David on #2247), cel shadows off by default', () => {
		expect(pickCelShadows('')).toBe(false);
		expect(pickCelShadows('?celshadows=on')).toBe(true);
		const band = CITY_LOOK.bands[1];
		expect(shadowTone(false, band)).toEqual([0.78, 0.76, 1.16, band * 0.86]);
	});

	it("is bluer than #334's pale tone, and never goes black (#87)", () => {
		const band = CITY_LOOK.bands[1];
		const blue = shadowTone(false, band);
		expect(blue[2] - blue[0]).toBeGreaterThan(1.06 - 0.88);
		const t = shadowTone(true, band);
		expect(t[3]).toBeLessThan(blue[3]);
		expect(t[3]).toBeGreaterThan(0.4);
		expect(Math.min(t[0], t[1], t[2]) * t[3]).toBeGreaterThan(0.25);
	});

	it('the cel compare is a uniform branch, not a new shader', () => {
		expect(SHADOW_UNIFORMS).toContain('shadowCel');
		expect(SHADOW_DECL).toContain('shadowCel > 0.5');
	});
});
