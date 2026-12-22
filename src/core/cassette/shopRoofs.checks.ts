// Checks that each shop's rooftop billboard stands on a flat roof (#893), shared
// by shopRoofs.test.ts (a few seeds) and shopRoofs.sweep.test.ts (many).
import { expect } from 'vitest';
import type { CityLayout } from '../city/layout';
import { streetDoorsOf } from '../city/interior';
import { shopBoards } from './boards';
import { cassetteSites } from './sites';

export function checkShopRoofs(layout: CityLayout, label = ''): void {
	const sites = cassetteSites(layout);
	if (!sites) throw new Error(`${label}: no cassette sites`);
	const boards = shopBoards(layout, sites);
	expect(boards.length, label).toBe(sites.stores.length + sites.stereos.length);
	for (const board of boards) {
		const b = layout.buildings[board.building]!;
		// No slanted part anywhere on the building, so none under the sign.
		for (const [i, p] of b.parts.entries())
			expect(
				p.slope,
				`${label} ${board.shop} building ${board.building} part ${i}`
			).toBeUndefined();
		// The legs stand on the roof they are measured from: the top part's level top.
		const top = b.parts.reduce((a, p) => (p.y1 > a.y1 ? p : a));
		expect(top.shape, `${label} ${board.shop}`).not.toBe('wedge');
		expect(board.roof, `${label} ${board.shop}`).toBe(top.y1);
	}
	// The shops are still where they were: their doors are still doors.
	for (const shop of [...sites.stores, ...sites.stereos]) {
		const doors = streetDoorsOf(layout, shop.building);
		expect(
			doors.some((d) => d.a[0] === shop.door.a[0] && d.a[1] === shop.door.a[1]),
			`${label} building ${shop.building} keeps its shop door`
		).toBe(true);
	}
}
