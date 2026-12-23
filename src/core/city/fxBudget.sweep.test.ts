// The slower cases of fxBudget.test.ts, moved out of the edit loop (#2713).
import { describe, expect, it } from 'vitest';
import { seeded } from '../breach/random';
import { evacuationSmoke } from '../smoke/column';
import { dressCity } from './dressing';
import { evacuate } from './evacuation';
import { fxShare } from './fxBudget';
import { macrossCity } from './levels';

describe('the effects’ slice of the city’s line (#519)', () => {
	it('counts a real evacuation’s pool inside its share', () => {
		for (const lowPower of [false, true]) {
			const layout = macrossCity(11);
			const evac = evacuate(layout, { lowPower }, dressCity(layout, { lowPower }));
			const smoke = evacuationSmoke(evac.smokes, { lowPower, rnd: seeded(402) });
			expect(2 * smoke.system.capacity).toBeLessThanOrEqual(fxShare('evacuationSmoke', lowPower));
		}
	});
});
