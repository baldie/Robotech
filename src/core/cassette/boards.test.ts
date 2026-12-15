import { describe, expect, it } from 'vitest';
import { cityLayout } from '../city/layout';
import { BOARD_MAX_TOP, pickShopBoards, SHOP_BOARD, shopBoards } from './boards';
import { cassetteSites } from './sites';

describe("the two shops' rooftop billboards (#690)", () => {
	for (const seed of [1, 7]) {
		const layout = cityLayout(seed);
		const sites = cassetteSites(layout)!;
		const boards = shopBoards(layout, sites);

		it(`stands one on each shop's highest roof, facing its door's street (seed ${seed})`, () => {
			expect(boards.map((b) => b.shop)).toEqual([
				...sites.stores.map(() => 'records'),
				...sites.stereos.map(() => 'radio')
			]);
			const shops = [...sites.stores, ...sites.stereos];
			for (const [b, shop] of boards.map((b, i) => [b, shops[i]!] as const)) {
				expect(b.building).toBe(shop.building);
				const top = Math.max(...layout.buildings[b.building]!.parts.map((p) => p.y1));
				expect(b.roof).toBe(top);
				expect(b.y).toBeGreaterThan(top);
				const l = layout.buildings[b.building]!.lot;
				expect(b.x).toBeGreaterThanOrEqual(l.x0);
				expect(b.x).toBeLessThanOrEqual(l.x1);
				expect(b.z).toBeGreaterThanOrEqual(l.z0);
				expect(b.z).toBeLessThanOrEqual(l.z1);
				// Faces the way the door opens.
				expect(Math.sin(b.yaw) * shop.out.x + Math.cos(b.yaw) * shop.out.z).toBeGreaterThan(0.7);
			}
		});

		it(`outsizes every other roof board, and stands over them (seed ${seed})`, () => {
			const roofSigns = layout.signs.filter((s) => s.roof);
			const biggest = Math.max(...roofSigns.map((s) => s.width * s.height));
			for (const b of boards) {
				expect(b.width * b.height).toBeGreaterThan(biggest);
				expect(b.height).toBeGreaterThan(Math.max(...roofSigns.map((s) => s.height)));
				// Clear over any board on its own roof's edge (they stand at most 8.1 m up).
				if (b.height === SHOP_BOARD.height) expect(b.y - b.roof).toBeGreaterThan(8.1);
			}
		});

		it(`keeps under the girders' airspace (seed ${seed})`, () => {
			for (const b of boards) expect(b.y + b.height).toBeLessThanOrEqual(BOARD_MAX_TOP);
		});
	}

	it('is the same for the same city', () => {
		const a = cityLayout(3);
		const b = cityLayout(3);
		expect(shopBoards(a, cassetteSites(a)!)).toEqual(shopBoards(b, cassetteSites(b)!));
	});

	it('ships standard, with ?shopboards=off the kill switch', () => {
		expect(pickShopBoards('')).toBe(true);
		expect(pickShopBoards('?shopboards=off')).toBe(false);
		expect(pickShopBoards('?shopboards=on')).toBe(true);
	});
});
