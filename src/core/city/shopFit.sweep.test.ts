import { describe, expect, it } from 'vitest';
import { createInteriors } from './interior';
import { macrossCity } from './levels';
import { checkCassetteDesks, checkShopFit, newTally } from './shopFit.checks';
import { CUP_SHELF, fitOf, LONG_FIXTURES, SHOP_FITS } from './shopFit';

describe('shop floor fixtures, every building of three cities (#1218)', () => {
	it('hold every check, and every kind gets its own fit somewhere', () => {
		const bad: string[] = [];
		const tally = newTally();
		const seen = new Set<string>();
		for (const seed of [1, 5, 9]) {
			const city = macrossCity(seed);
			const interiors = createInteriors(city, 64);
			for (let id = 0; id < city.buildings.length; id++) {
				if (city.buildings[id]!.depot) continue;
				const inside = interiors.interiorFor(id);
				if (inside.shop !== undefined) seen.add(inside.shop);
				checkShopFit(city, inside, bad, tally);
			}
			checkCassetteDesks(city, (id) => interiors.interiorFor(id), bad);
		}
		expect(bad).toEqual([]);
		expect(tally.fitted).toBeGreaterThanOrEqual(tally.floors / 2);
		// Every kind with a fit of its own that the cities have shows it at least once.
		const missing = [...seen].filter(
			(k) => k in SHOP_FITS && fitOf(k).length && !tally.kinds.has(k)
		);
		expect(missing).toEqual([]);
		// The venues' long pieces (#1313) and the cup shelf each stand somewhere.
		for (const item of [...LONG_FIXTURES, CUP_SHELF.item])
			expect(tally.items.get(item) ?? 0, item).toBeGreaterThan(0);
	}, 600_000);
});
