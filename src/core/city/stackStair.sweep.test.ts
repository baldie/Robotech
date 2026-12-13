import { describe, expect, it } from 'vitest';
import { cityLayout } from './layout';
import { checkStackStair, stackedIds } from './stackStair.checks';

// The exhaustive case behind stackStair.test.ts (#1249, #472): every building
// whose stair climbs from one part into another, on every seed's city, its
// lower roofs open over the stair and nowhere else. Not in ci:fast.
const SEEDS = Array.from({ length: 40 }, (_, i) => i);

describe('the stair through a stacked part’s roof, every seed (#1249)', () => {
	for (const seed of SEEDS)
		it(`seed ${seed}`, () => {
			const city = cityLayout(seed);
			let climbs = 0;
			for (const id of stackedIds(city)) climbs += checkStackStair(city, id);
			expect(climbs).toBeGreaterThan(0);
		}, 300_000);
});
