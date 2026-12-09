import { describe, expect, it } from 'vitest';
import { BLOOMS } from '../bloom/looks';
import { PROP_BANDS } from './kitView';
import { PROP_FRAGMENT, PROP_LIT_CAP, PROP_VERTEX, propFragment } from './propShader';

describe('prop shader distance fade (#353)', () => {
	it('never scales a vertex by the fade', () => {
		expect(PROP_VERTEX).not.toMatch(/position\s*\*/);
		expect(PROP_VERTEX).toContain('finalWorld * vec4(position, 1.0)');
	});

	it('dissolves by a screen door instead, near and stand-in on complementary thresholds', () => {
		expect(PROP_FRAGMENT).toContain('discard');
		expect(PROP_FRAGMENT).toContain('vFade.x <= t');
		expect(PROP_FRAGMENT).toContain('vFade.y < 1.0 - t');
		expect(PROP_FRAGMENT).toMatch(/gl_FragColor = vec4\(.*, 1\.0\)/);
	});

	it('Bayer index covers 0-15 once', () => {
		const idx = new Set<number>();
		for (let x = 0; x < 4; x++)
			for (let y = 0; y < 4; y++) {
				const lx = x % 2,
					ly = y % 2,
					hx = x >> 1,
					hy = y >> 1;
				idx.add(8 * Math.abs(lx - ly) + 4 * ly + 2 * Math.abs(hx - hy) + hx);
			}
		expect(idx.size).toBe(16);
		expect(Math.max(...idx)).toBe(15);
	});
});

describe('lit surfaces stay under the bloom (#348)', () => {
	// The office wall panels' skirting is a pure-white texel (255) on a face
	// turned to the key: 1.0 in the top band, past the bloom threshold, so it
	// glowed like a light strip.
	it('caps a banded surface below every bloom threshold', () => {
		for (const look of Object.values(BLOOMS))
			expect(PROP_LIT_CAP * PROP_BANDS[1]).toBeLessThan(look.threshold);
	});

	it('caps only inside the banded branch, so a light (vertex alpha 0) still blooms', () => {
		for (const mode of ['off', 'contact', 'full'] as const) {
			const src = propFragment(mode);
			const branch = src.indexOf('if (vColor.a > 0.5)');
			const cap = src.indexOf(`vec3(${PROP_LIT_CAP.toFixed(2)})`);
			expect(branch).toBeGreaterThan(0);
			expect(cap).toBeGreaterThan(branch);
		}
	});
});
