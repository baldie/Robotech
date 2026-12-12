import { describe, expect, it } from 'vitest';
import { cityLayout } from '../city/layout';
import { macrossCity, withLevels } from '../city/levels';
import { checkShopRoofs } from './shopRoofs.checks';
import { cassetteSites } from './sites';

describe('a shop with a rooftop billboard has a flat roof (#893)', () => {
	// Seed 2: the radio shop is a wedge as laid out; seed 3: the record store.
	it('flattens the shop building a billboard stands on', () => {
		for (const seed of [2, 3]) checkShopRoofs(macrossCity(seed), `seed ${seed}`);
	});

	it('leaves every other building, and the shops, as they were laid out', () => {
		const seed = 2;
		const city = macrossCity(seed);
		const laid = withLevels(cityLayout(seed));
		const sites = cassetteSites(city)!;
		const shops = new Set([sites.store.building, sites.stereo.building]);
		expect(city.buildings.length).toBe(laid.buildings.length);
		let flattened = 0;
		city.buildings.forEach((b, i) => {
			const before = laid.buildings[i]!;
			if (!shops.has(i)) {
				expect(b.parts.map((p) => p.slope)).toEqual(before.parts.map((p) => p.slope));
				return;
			}
			b.parts.forEach((p, j) => {
				const q = before.parts[j]!;
				// Its top level where the slope came down to, under the old roof.
				const y1 = q.slope ? q.y1 - q.slope.drop : q.y1;
				expect([p.x0, p.x1, p.y0, p.y1, p.z0, p.z1]).toEqual([q.x0, q.x1, q.y0, y1, q.z0, q.z1]);
				if (q.slope) flattened++;
			});
		});
		expect(flattened).toBeGreaterThan(0);
		expect(city.signs.length).toBe(laid.signs.length);
		expect(city.props).toEqual(laid.props);
	});
});
