import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
	GLAZED,
	glassGate,
	glassExpression,
	shopGate,
	shopExpression
} from '../../core/city/facade';
import { Geo, SEED_STEPS, steadySeed } from './geometry';
import { CITY_FRAGMENT } from './shader';

describe('the city shader and core/city/facade (#217)', () => {
	it('paints every facade pattern from the one table the interiors cut windows from', () => {
		for (const facade of GLAZED)
			expect(CITY_FRAGMENT, facade).toContain(`glass = ${glassExpression(facade)};`);
		expect(CITY_FRAGMENT).toContain(`glass *= ${glassGate()};`);
		expect(CITY_FRAGMENT).toContain(`if (wall && shops && ${shopGate()})`);
		expect(CITY_FRAGMENT).toContain(`float pane = ${shopExpression()};`);
	});

	it('keeps no window number of its own', () => {
		// The pulse calls on uv.x and y in the window branches all come from the table.
		const source = readFileSync(new URL('./shader.ts', import.meta.url), 'utf8');
		const branch = source.slice(
			source.indexOf('if (wall && pattern >= 1.0'),
			source.indexOf('if (glass > 0.0)')
		);
		const literal = /glass\s*\*?=\s*[^$;]*pulse\(/;
		expect(literal.test(branch)).toBe(false);
	});
});

describe('face seeds hold still as the camera moves (#486)', () => {
	it('hashes the seed only once it is back on its whole step', () => {
		// An interpolated varying is off by a hair that changes with the view; a
		// sine hash turns that hair into a different panel at every pixel.
		const uses = CITY_FRAGMENT.split('\n').filter((line) => line.includes('vExtra.y'));
		expect(uses).toHaveLength(1);
		expect(uses[0]).toContain(`floor(vExtra.y * ${SEED_STEPS.toFixed(1)} + 0.5)`);
		expect(CITY_FRAGMENT).toContain('float wallSeed = faceSeed');
	});

	it('stores every seed on a whole step, exact in a float', () => {
		for (const seed of [0, 0.17, 0.52, 0.86, 0.999999, 1.25, -0.3, Math.PI]) {
			const s = steadySeed(seed);
			expect(s).toBeGreaterThanOrEqual(0);
			expect(s).toBeLessThan(1);
			expect(Number.isInteger(s * SEED_STEPS)).toBe(true);
			expect(Math.fround(s)).toBe(s);
		}
		const g = new Geo();
		g.quad([0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], {
			color: [1, 1, 1],
			pattern: 0,
			seed: 0.17
		});
		for (let i = 1; i < g.uv2s.length; i += 2)
			expect(Number.isInteger(g.uv2s[i]! * SEED_STEPS)).toBe(true);
	});
});
