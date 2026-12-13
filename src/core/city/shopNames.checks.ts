// One business per building (#1094), shared by shopNames.test.ts (a few seeds)
// and shopNames.sweep.test.ts (many): every shopfront sign over one building
// reads the same name in the same style, whatever kind of building it is, the
// White Dragon's and the two cassette shops' included. Rooftop billboards are
// ads, not shop names, so they are left out.
import { expect } from 'vitest';
import type { CityLayout, Sign } from './layout';

export function checkShopNames(layout: CityLayout, label = ''): void {
	const by = new Map<number, Sign[]>();
	for (const s of layout.signs) {
		if (s.roof || s.building === undefined || s.building < 0) continue;
		const list = by.get(s.building) ?? [];
		list.push(s);
		by.set(s.building, list);
	}
	for (const [id, signs] of by) {
		const names = [...new Set(signs.map((s) => `${s.label} / style ${s.style}`))];
		expect(names, `${label} building ${id} (${signs.length} signs)`).toHaveLength(1);
	}
}

/** How many buildings carry more than one shopfront sign: the cases the check bites on. */
export function multiSigned(layout: CityLayout): number {
	const count = new Map<number, number>();
	for (const s of layout.signs)
		if (!s.roof && s.building !== undefined && s.building >= 0)
			count.set(s.building, (count.get(s.building) ?? 0) + 1);
	return [...count.values()].filter((n) => n > 1).length;
}
