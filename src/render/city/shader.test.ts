import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
	GLAZED,
	glassGate,
	glassExpression,
	shopGate,
	shopExpression
} from '../../core/city/facade';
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
