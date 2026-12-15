// Checks that each cassette shop's building carries its own trade only (#784),
// shared by shopSigns.test.ts (a few seeds) and shopSigns.sweep.test.ts (many).
import { expect } from 'vitest';
import { WHITE_DRAGON, type CityLayout } from '../city/layout';
import { SHOP_SIGN } from './shopSigns';
import { cassetteSites, type Shop } from './sites';

export function checkShopSigns(layout: CityLayout, label = ''): void {
	const sites = cassetteSites(layout);
	if (!sites) throw new Error(`${label}: no cassette sites`);
	for (const [shop, trade] of [
		...sites.stereos.map((s): [Shop, string] => [s, SHOP_SIGN.stereo]),
		...sites.stores.map((s): [Shop, string] => [s, SHOP_SIGN.store])
	] as const) {
		const signs = layout.signs.filter((s) => !s.roof && s.building === shop.building);
		expect(signs.length, `${label} ${trade} building has a sign`).toBeGreaterThan(0);
		for (const s of signs)
			if (s.label !== WHITE_DRAGON) expect(s.label, `${label} ${trade} building`).toBe(trade);
		expect(shop.sign, label).toBe(trade);
	}
}
