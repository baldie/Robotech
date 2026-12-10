// The checks on where Minmei's disc and the stereo are (#655), shared by
// cassette.test.ts (a few seeds) and sites.sweep.test.ts (many).
import { expect } from 'vitest';
import type { CityLayout } from '../city/layout';
import { itemSize } from '../city/kits';
import {
	OWN_DESK,
	OWN_DESK_TOP,
	STEREO_SIGNS,
	STORE_SIGNS,
	type CassetteSites,
	type Shop
} from './sites';

/**
 * The disc is in a shop under a RECORDS or MUSIC sign, the stereo under a
 * RADIO or ELECTRONICS one: a real shopfront sign over that building, on the
 * door's side. Each rests on the desk's top, inside its shop's lot.
 */
export function checkSites(layout: CityLayout, sites: CassetteSites, label = ''): void {
	const shops: [Shop, readonly string[]][] = [
		[sites.store, STORE_SIGNS],
		[sites.stereo, STEREO_SIGNS]
	];
	for (const [shop, kinds] of shops) {
		expect(kinds, label).toContain(shop.sign);
		const sign = layout.signs.find(
			(g) =>
				!g.roof &&
				g.building === shop.building &&
				g.label === shop.sign &&
				Math.sin(g.yaw) * shop.out.x + Math.cos(g.yaw) * shop.out.z > 0.9
		);
		expect(sign, `${label} ${shop.sign} sign over building ${shop.building}`).toBeDefined();
		// On the desk's top, the desk on the shop's floor, square to the door.
		expect(shop.top, label).toBeCloseTo(itemSize(OWN_DESK)[1], 5);
		expect(shop.top, label).toBe(OWN_DESK_TOP);
		expect(shop.at.y, label).toBe(shop.door.y0);
		expect(Math.sin(shop.yaw) * shop.out.x + Math.cos(shop.yaw) * shop.out.z, label).toBeCloseTo(
			1,
			6
		);
		const lot = layout.buildings[shop.building]!.lot;
		expect(shop.at.x > lot.x0 && shop.at.x < lot.x1, label).toBe(true);
		expect(shop.at.z > lot.z0 && shop.at.z < lot.z1, label).toBe(true);
	}
}
