import { describe, expect, it } from 'vitest';
import { shadowTone } from './shadowLook';
import { CITY_LOOK } from './looks';
import { SHADOW_DECL, SHADOW_UNIFORMS } from './shadowShader';

describe('shadow look (#2247)', () => {
	it('ships the cel blue tint (David on #2247) the darker cel tone (#2414) and the deeper shade (#2514)', () => {
		const band = CITY_LOOK.bands[1];
		expect(shadowTone(band)).toEqual([0.78, 0.76, 1.16, band * 0.86 * 0.82 * 0.8]);
	});

	it("is bluer than #334's pale tone, and never goes black (#87)", () => {
		const band = CITY_LOOK.bands[1];
		const t = shadowTone(band);
		expect(t[2] - t[0]).toBeGreaterThan(1.06 - 0.88);
		// 0.49 before David's Long and deep (#2514) took a fifth off it.
		expect(t[3]).toBeGreaterThan(0.35);
		expect(Math.min(t[0], t[1], t[2]) * t[3]).toBeGreaterThan(0.25);
	});

	it('one hard compare a texel, no branch and no uniform for it', () => {
		expect(SHADOW_UNIFORMS).not.toContain('shadowCel');
		expect(SHADOW_DECL).not.toContain('shadowCel');
	});
});
