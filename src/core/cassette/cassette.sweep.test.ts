// The slower cases of cassette.test.ts, moved out of the edit loop (#2713).
import { describe, expect, it } from 'vitest';
import { gap } from '../city/placement';
import { macrossCity } from '../city/levels';
import { CASSETTE } from './cassette';
import { cassetteSites } from './sites';

describe("Minmei's cassette (#450)", () => {
	it('puts the record store and the stereo in two shops far apart, the same every time (#439)', () => {
		for (const seed of [1, 7, 23]) {
			const layout = macrossCity(seed);
			const s = cassetteSites(layout)!;
			expect(s).not.toBeNull();
			expect(s.stores[0]!.building).not.toBe(s.stereos[0]!.building);
			expect(s.stores[0]!.door.shop && s.stereos[0]!.door.shop).toBe(true);
			const lots = [s.stores[0]!, s.stereos[0]!].map((x) => layout.buildings[x.building]!.lot);
			expect(gap(lots[0]!, lots[1]!)).toBeGreaterThanOrEqual(CASSETTE.apart);
			// Each spot is inside its own building's lot, on its ground floor.
			[s.stores[0]!, s.stereos[0]!].forEach((x, i) => {
				const lot = lots[i]!;
				expect(x.at.x).toBeGreaterThan(lot.x0);
				expect(x.at.x).toBeLessThan(lot.x1);
				expect(x.at.z).toBeGreaterThan(lot.z0);
				expect(x.at.z).toBeLessThan(lot.z1);
				expect(x.at.y).toBe(x.door.y0);
			});
			expect(cassetteSites(macrossCity(seed))).toEqual(s);
		}
	});
});
