import { describe, expect, it } from 'vitest';
import { pickCelShadows, pickShadowMood, shadowTone } from './shadowLook';
import { CITY_LOOK } from './looks';
import { SHADOW_DECL, SHADOW_UNIFORMS } from './shadowShader';

describe('shadow look (#2247)', () => {
	it("defaults to today's look", () => {
		expect(pickShadowMood('')).toBe('today');
		expect(pickShadowMood('?shadowmood=nope')).toBe('today');
		expect(pickCelShadows('')).toBe(false);
		// #334's tone, unchanged.
		expect(shadowTone('today', false, CITY_LOOK.bands[1])).toEqual([
			0.88,
			0.91,
			1.06,
			CITY_LOOK.bands[1] * 0.9
		]);
	});

	it('reads the moods and the toggle', () => {
		expect(pickShadowMood('?shadowmood=blue')).toBe('blue');
		expect(pickShadowMood('?shadowmood=Wartime')).toBe('wartime');
		expect(pickCelShadows('?celshadows=on')).toBe(true);
	});

	it('cel blue is bluer than today, wartime warmer and darker; none goes black (#87)', () => {
		const band = CITY_LOOK.bands[1];
		const today = shadowTone('today', false, band);
		const blue = shadowTone('blue', false, band);
		const war = shadowTone('wartime', false, band);
		expect(blue[2] - blue[0]).toBeGreaterThan(today[2] - today[0]);
		expect(war[0]).toBeGreaterThan(war[2]);
		expect(war[3]).toBeLessThan(today[3]);
		for (const mood of ['today', 'blue', 'wartime'] as const) {
			const t = shadowTone(mood, true, band);
			expect(t[3]).toBeLessThan(shadowTone(mood, false, band)[3]);
			expect(t[3]).toBeGreaterThan(0.4);
			expect(Math.min(t[0], t[1], t[2]) * t[3]).toBeGreaterThan(0.25);
		}
	});

	it('the cel compare is a uniform branch, not a new shader', () => {
		expect(SHADOW_UNIFORMS).toContain('shadowCel');
		expect(SHADOW_DECL).toContain('shadowCel > 0.5');
	});
});
