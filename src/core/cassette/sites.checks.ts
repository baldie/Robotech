// The checks on where Minmei's disc and the stereo are (#655), shared by
// cassette.test.ts (a few seeds) and sites.sweep.test.ts (many).
import { expect } from 'vitest';
import type { CityLayout } from '../city/layout';
import { cityProxies } from '../city/biome';
import { CASSETTE } from './cassette';
import { itemSize } from '../city/kits';
import { gap } from '../city/placement';
import {
	OWN_DESK,
	OWN_DESK_TOP,
	STEREO_SIGNS,
	STORE_SIGNS,
	holdSpots,
	SPACING_STEPS,
	type CassetteSites,
	type Shop
} from './sites';

/**
 * The disc is in a shop under a RECORDS or MUSIC sign, the stereo under a
 * RADIO or ELECTRONICS one: a real shopfront sign over that building, on the
 * door's side. Each rests on the desk's top, inside its shop's lot.
 */
export function checkSites(layout: CityLayout, sites: CassetteSites, label = ''): void {
	// Three of each (#1482), spread: no two of a kind within the spacing, no record
	// store by a radio shop, at the closest step a crowded city may take.
	expect(sites.stores.length, label).toBe(CASSETTE.shops);
	expect(sites.stereos.length, label).toBe(CASSETTE.shops);
	const least = Math.min(...SPACING_STEPS);
	const lot = (s: Shop) => layout.buildings[s.building]!.lot;
	for (const kind of [sites.stores, sites.stereos])
		kind.forEach((a, i) =>
			kind
				.slice(i + 1)
				.forEach((b) =>
					expect(gap(lot(a), lot(b)), label).toBeGreaterThanOrEqual(CASSETTE.spacing * least)
				)
		);
	for (const a of sites.stores)
		for (const b of sites.stereos)
			expect(gap(lot(a), lot(b)), label).toBeGreaterThanOrEqual(CASSETTE.apart * least);
	const shops: [Shop, readonly string[]][] = [
		...sites.stores.map((s): [Shop, readonly string[]] => [s, STORE_SIGNS]),
		...sites.stereos.map((s): [Shop, readonly string[]] => [s, STEREO_SIGNS])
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

/**
 * Where the song's held Zentraedi stand (#786): at least a wave's three spots,
 * on the street (soles at 0) out in front of the stereo's door, the best near
 * it, each clear of every building's lot and of the others.
 */
export function checkHoldSpots(layout: CityLayout, sites: CassetteSites, label = ''): void {
	const solids = cityProxies(layout).slice(0, -6);
	sites.stereos.forEach((stereo, j) =>
		checkStereoSpots(layout, stereo, solids, `${label} radio ${j}`)
	);
}

function checkStereoSpots(
	layout: CityLayout,
	stereo: Shop,
	solids: ReturnType<typeof cityProxies>,
	label: string
): void {
	const spots = holdSpots(stereo, solids);
	expect(spots.length, label).toBeGreaterThanOrEqual(3);
	const { door, out } = stereo;
	const mx = (door.a[0] + door.b[0]) / 2;
	const mz = (door.a[1] + door.b[1]) / 2;
	expect(Math.hypot(spots[0]!.x - mx, spots[0]!.z - mz), label).toBeLessThan(40);
	spots.forEach((p, i) => {
		const at = `${label} spot ${i}`;
		expect(p.y, at).toBe(0);
		expect((p.x - mx) * out.x + (p.z - mz) * out.z, at).toBeGreaterThan(CASSETTE.holdClear - 0.01);
		expect(Math.hypot(p.x - mx, p.z - mz), at).toBeLessThan(120);
		for (const q of spots.slice(i + 1))
			expect(Math.hypot(p.x - q.x, p.z - q.z), at).toBeGreaterThanOrEqual(CASSETTE.holdSpread);
		for (const b of layout.buildings) {
			const l = b.lot;
			const dx = Math.max(l.x0 - p.x, 0, p.x - l.x1);
			const dz = Math.max(l.z0 - p.z, 0, p.z - l.z1);
			expect(Math.hypot(dx, dz), at).toBeGreaterThanOrEqual(CASSETTE.holdClear - 0.01);
		}
	});
}
