// The slower cases of rivercars.test.ts, moved out of the edit loop (#2713).
import { describe, expect, it } from 'vitest';
import { parkedCars } from './dressing';
import { evacuate } from './evacuation';
import { dressCity } from './dressing';
import { cityLayout } from './layout';
import { macrossCity } from './levels';
import { CARS } from './rivercars.checks';

describe('River City’s six cars (#1044)', () => {
	it('are every car the city has', () => {
		expect(CARS).toHaveLength(6);
		for (const seed of [3, 7])
			for (const layout of [cityLayout(seed), macrossCity(seed)]) {
				const all = [
					...parkedCars(layout),
					...evacuate(layout, { lowPower: false }, dressCity(layout, { lowPower: false })).cars
				];
				expect(all.length).toBeGreaterThan(50);
				expect(
					all.every((c) => c.item.startsWith('rivercars/')),
					`${seed}`
				).toBe(true);
			}
	});
});
