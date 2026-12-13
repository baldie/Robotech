import { describe, expect, it } from 'vitest';
import { cityLayout, WHITE_DRAGON } from './layout';
import { macrossCity } from './levels';
import { checkShopNames, multiSigned } from './shopNames.checks';

describe('one shop name per building (#1094)', () => {
	it('every shopfront sign over a building reads the same name, in the same style', () => {
		const flat = cityLayout(7);
		checkShopNames(flat, 'cityLayout(7)');
		expect(multiSigned(flat)).toBeGreaterThan(0);
		for (const seed of [100, 101]) checkShopNames(macrossCity(seed), `macrossCity(${seed})`);
	});

	it('the White Dragon names its whole building', () => {
		const city = macrossCity(100);
		const dragon = city.signs.find((s) => s.label === WHITE_DRAGON);
		expect(dragon?.building).toBeDefined();
		for (const s of city.signs)
			if (!s.roof && s.building === dragon!.building) expect(s.label).toBe(WHITE_DRAGON);
	});
});
