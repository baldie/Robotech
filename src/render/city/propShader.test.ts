import { describe, expect, it } from 'vitest';
import { PROP_FRAGMENT, PROP_VERTEX } from './propShader';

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
