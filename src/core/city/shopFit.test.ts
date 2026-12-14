import { describe, expect, it } from 'vitest';
import { pickShopFit } from './pick';
import { interiorFor, type Interior } from './interior';
import { withPlainShops } from './layout';
import { macrossCity } from './levels';
import { checkCassetteDesks, checkFits, checkShopFit, newTally } from './shopFit.checks';
import { fitOf, SHOP_FITS, shopFitOf, shopFitSeed } from './shopFit';

const layout = macrossCity(1);
/** A small, seeded sample: the first shop floors of the city. */
const shops: Interior[] = [];
for (let id = 0; id < layout.buildings.length && shops.length < 24; id++) {
	if (layout.buildings[id]!.depot) continue;
	const inside = interiorFor(layout, id);
	if (inside.floors[0]?.plan === 'shops') shops.push(inside);
}

describe('shop floor fixtures by shop kind (#1218)', () => {
	it('is standard, an Experimental switch: `?shopfit=off` leaves the units without', () => {
		expect(pickShopFit('')).toBe('kit');
		expect(pickShopFit('?shopfit=off')).toBe('off');
		const plain = withPlainShops(layout);
		for (const inside of shops.slice(0, 6)) {
			const bare = interiorFor(plain, inside.id);
			expect(bare.shop).toBeUndefined();
			expect(shopFitOf(bare, 0)).toEqual([]);
		}
	});

	it('gives each kind its own fit, a counter to the rest, nothing to the cassette shops', () => {
		const bad: string[] = [];
		checkFits(bad);
		expect(bad).toEqual([]);
		expect(fitOf('MARKET').map((p) => p.item)).toContain('checkout');
		expect(fitOf('CAFE').map((p) => p.item)).toContain('coffeebar');
		// The venues' tables (#1313): Cafe Rosa's bistro sets, La Riva's dining sets.
		expect(fitOf('CAFE').map((p) => p.item)).toContain('venue/bistro-set');
		expect(fitOf('NOODLES').map((p) => p.item)).toContain('venue/dining-set');
		expect(fitOf('BAKERY').map((p) => p.item)).toContain('bakery');
		expect(fitOf('BANK').map((p) => p.item)).toEqual(['counter']);
		expect(fitOf('').map((p) => p.item)).toEqual(['counter']);
		expect(SHOP_FITS.RECORDS).toEqual([]);
		expect(SHOP_FITS.RADIO).toEqual([]);
	});

	it('furnishes most shop floors, in their units, clear of the doors, lanes, shelves and offices, every door reaching the stair', () => {
		const bad: string[] = [];
		const tally = newTally();
		for (const inside of shops) checkShopFit(layout, inside, bad, tally);
		checkCassetteDesks(layout, (id) => interiorFor(layout, id), bad);
		expect(bad).toEqual([]);
		expect(tally.floors).toBeGreaterThan(12);
		expect(tally.fitted).toBeGreaterThanOrEqual(tally.floors / 2);
	});

	it('is the same every visit, on a stream of its own', () => {
		const inside = shops.find((s) => shopFitOf(s, 0).length > 0)!;
		const again = interiorFor(layout, inside.id);
		expect(shopFitOf(again, 0)).toEqual(shopFitOf(inside, 0));
		expect(shopFitSeed(inside.seed, 0)).not.toBe(shopFitSeed(inside.seed, 1));
	});
});
