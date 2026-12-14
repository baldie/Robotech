import { describe, expect, it } from 'vitest';
import {
	coverage,
	expectBoxes,
	expectFacing,
	expectOldSigns,
	expectRelief,
	expectShopsMatchSigns,
	expectSteady,
	expectVariety,
	reliefCity
} from './relief.checks';

// Kit relief on the low-rise walls (#1051): one seeded city, its street doors
// on a sample of its buildings (relief.sweep.test.ts runs every seed of the
// sweep and every building's doors).
describe('the facade relief (#1051)', () => {
	const seed = 5;
	const city = reliefCity(seed);
	it('stands every piece round its pane, never over one, clear of every story place', () => {
		expect(city.pieces.length).toBeGreaterThan(500);
		const withShops = [
			...new Set(city.pieces.filter((p) => p.kind === 'shop').map((p) => p.building))
		];
		const without = [
			...new Set(city.pieces.filter((p) => p.kind !== 'shop').map((p) => p.building))
		];
		expectRelief(city, [...withShops.slice(0, 6), ...without.slice(0, 6)]);
	}, 120_000);
	it('fronts each shop as its sign says, partners in Japanese, story signs alone (#1292)', () => {
		const { bilingual, japanese, shops } = expectShopsMatchSigns(city);
		expect(bilingual).toBeGreaterThan(0);
		// About one shop in three wears Japanese lettering, bilingual or alone.
		const share = (bilingual + japanese) / shops;
		expect(share).toBeGreaterThan(0.2);
		expect(share).toBeLessThan(0.6);
	});
	it('fronts any shop with any shopfront under ?signs=old (#1292)', () => {
		expectOldSigns(seed);
	}, 60_000);
	it('dresses neighbours apart, one shopfront to a building', () => {
		expectVariety(city);
	});
	it('wears every kind of piece', () => {
		const seen = {
			walls: new Set<string>(),
			kinds: new Set<string>(),
			dresses: new Set<string>(),
			shops: new Set<string>()
		};
		coverage(city, seen);
		expect([...seen.kinds].sort()).toEqual(['balcony', 'head', 'ledge', 'shop', 'sill']);
	});
	it('is the same for the same city', () => {
		expectSteady(seed, city.pieces);
	}, 60_000);
	it('builds its head and sill as the kits table says', () => {
		expectBoxes();
	});
	it('uploads a wall only while the eye stands in front of it', () => {
		expectFacing(city.pieces);
	});
});
