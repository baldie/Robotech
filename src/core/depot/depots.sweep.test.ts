// The slower cases of depots.test.ts, moved out of the edit loop (#2713).
import { describe, expect, it } from 'vitest';
import { macrossCity } from '../city/levels';
import { gap } from '../city/placement';
import { deadEndLot, lotOnLegs } from '../city/reach';
import { DEPOT, depotCandidates, pickDepots } from './depots';

describe('the depots (#446)', () => {
	it('are a few, spread across the city, on the wide streets, the same for the same city', () => {
		for (const seed of [0, 7, 11, 29]) {
			const city = macrossCity(seed);
			const ids = pickDepots(city);
			expect(ids.length).toBeGreaterThanOrEqual(2);
			expect(ids.length).toBeLessThanOrEqual(DEPOT.max);
			expect(pickDepots(macrossCity(seed))).toEqual(ids);
			for (let a = 0; a < ids.length; a++)
				for (let b = a + 1; b < ids.length; b++)
					expect(
						gap(city.buildings[ids[a]!]!.lot, city.buildings[ids[b]!]!.lot)
					).toBeGreaterThanOrEqual(DEPOT.spacing);
			const ok = new Set(depotCandidates(city));
			for (const id of ids) {
				expect(ok.has(id)).toBe(true);
				// #439 rules 6 and 7: reached on foot from the street, never up a dead end.
				const lot = city.buildings[id]!.lot;
				expect(lotOnLegs(city, lot)).toBe(true);
				expect(deadEndLot(city, lot)).toBe(false);
			}
		}
	});
});
