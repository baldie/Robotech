// The slower cases of evacuation.test.ts, moved out of the edit loop (#2713).
import { describe, expect, it } from 'vitest';
import { dressCity } from './dressing';
import { evacuate } from './evacuation';
import { cityLayout } from './layout';

describe('evacuate (#336)', () => {
	it('does the same on a flat city', () => {
		const layout = cityLayout(5);
		const e = evacuate(layout, { lowPower: false }, dressCity(layout, { lowPower: false }));
		expect(e.smokes.length).toBeGreaterThanOrEqual(2);
	});
});
