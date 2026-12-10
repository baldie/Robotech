// The checks on where Minmei's disc and the stereo are (#655), shared by
// cassette.test.ts (a few seeds) and sites.sweep.test.ts (many).
import { expect } from 'vitest';
import type { CityLayout } from '../city/layout';
import { interiorFor } from '../city/interior';
import { itemSize, type ItemRef } from '../city/kits';
import type { Placement } from '../city/dressing';
import { officeFloor } from '../city/wreck';
import {
	BOOMBOX_ITEM,
	OWN_DESK_TOP,
	STEREO_SIGNS,
	STORE_SIGNS,
	SURFACES,
	TAPE_ITEM,
	type CassetteSites,
	type Shop
} from './sites';

/** Is (x, z) on placement `p`'s plan footprint, `slack` metres in from its edge? */
function onTop(p: Placement, x: number, z: number, slack = 0): boolean {
	const [w, , d] = itemSize(p.item);
	const dx = x - p.x,
		dz = z - p.z;
	const along = dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw);
	const across = dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw);
	return Math.abs(along) <= w / 2 - slack + 1e-6 && Math.abs(across) <= d / 2 - slack + 1e-6;
}

/** The model's four corners on plan, resting at `shop`. */
function corners(shop: Shop, item: ItemRef): [number, number][] {
	const [w, , d] = itemSize(item);
	const c = Math.cos(shop.yaw),
		s = Math.sin(shop.yaw);
	return [
		[-1, -1],
		[1, -1],
		[1, 1],
		[-1, 1]
	].map(([a, b]) => {
		const u = (a! * w) / 2,
			v = (b! * d) / 2;
		return [shop.at.x + u * c + v * s, shop.at.z - u * s + v * c];
	});
}

/**
 * The disc is in a shop under a RECORDS or MUSIC sign, the stereo under a
 * RADIO or ELECTRONICS one: a real shopfront sign over that building, on the
 * door's side. Each rests on a desktop: one of the shop's own desks or
 * tables, the whole model on its top at its height, or the desk brought in.
 */
export function checkSites(layout: CityLayout, sites: CassetteSites, label = ''): void {
	const shops: [Shop, readonly string[], ItemRef][] = [
		[sites.store, STORE_SIGNS, TAPE_ITEM],
		[sites.stereo, STEREO_SIGNS, BOOMBOX_ITEM]
	];
	for (const [shop, kinds, item] of shops) {
		expect(kinds, label).toContain(shop.sign);
		const sign = layout.signs.find(
			(g) =>
				!g.roof &&
				g.building === shop.building &&
				g.label === shop.sign &&
				Math.sin(g.yaw) * shop.out.x + Math.cos(g.yaw) * shop.out.z > 0.9
		);
		expect(sign, `${label} ${shop.sign} sign over building ${shop.building}`).toBeDefined();
		if (shop.desk) {
			expect(SURFACES.has(shop.desk), label).toBe(true);
			const inside = interiorFor(layout, shop.building);
			const desk = officeFloor(inside, 0, false).find(
				(p) =>
					p.item === shop.desk &&
					Math.abs(p.y - shop.at.y) < 0.05 &&
					corners(shop, item).every(([x, z]) => onTop(p, x, z))
			);
			expect(desk, `${label} ${item} on a ${shop.desk}`).toBeDefined();
			expect(shop.top, label).toBeCloseTo(itemSize(desk!.item)[1], 5);
		} else {
			expect(shop.top, label).toBeCloseTo(OWN_DESK_TOP, 5);
		}
	}
}
