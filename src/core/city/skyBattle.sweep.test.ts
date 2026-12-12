import { describe, expect, it } from 'vitest';
import { macrossCity } from './levels';
import { eyesOf, sightReport } from './skyBattle.checks';

// The exhaustive case behind skyBattle.test.ts (#1013, #472): more cities.
describe('the battle seen from the city, every sampled seed (#1013)', () => {
	for (let seed = 1; seed <= 24; seed++) {
		it(`city ${seed}`, () => {
			const city = macrossCity(seed);
			const r = sightReport(city, eyesOf(city));
			expect(r.worse).toEqual([]);
			expect(r.needless).toEqual([]);
			for (const what of ['on foot', 'battloid', 'guardian', 'fighter'])
				expect(r.high[what], what).toBeGreaterThan(0.25);
			expect(r.high['footbridge'], 'footbridge').toBeGreaterThan(0.15);
			for (const what of Object.keys(r.low))
				expect(r.high[what]!, what).toBeGreaterThanOrEqual(r.low[what]! - 0.02);
		});
	}
});
