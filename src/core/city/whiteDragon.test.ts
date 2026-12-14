import { describe, expect, it } from 'vitest';
import { cordGeometry } from '../../render/city/build';
import { createRoomLanterns } from '../../render/city/roomLanterns';
import { EXPERIMENTS } from '../experiments';
import { boxOf } from '../onfoot/furniture';
import { interiorFor, type Interior } from './interior';
import { itemSize, PROCEDURAL_ITEMS } from './kits';
import { LanternSwing, lanternHeight } from './lanterns';
import { WHITE_DRAGON } from './layout';
import { furnishOfficeFloor, officeKits, overlaps } from './office';
import { pickWhiteDragon } from './pick';
import { footprintOf, laneOf, shopFitOf, shopUnits } from './shopFit';
import { inShopUnits } from './shopUnits';
import { cityLayout } from './simCity';
import { CORD_ITEM, DRAGON_ITEMS, hangOf, hungOf } from './whiteDragon';

/** City 4's White Dragon (four units, double-height) and city 6's (one unit, one storey). */
const SEEDS = [4, 6];
const dragonOf = (search: string, seed: number): Interior => {
	const layout = cityLayout(search, seed);
	const id = layout.signs.find((s) => !s.roof && s.label === WHITE_DRAGON)!.building!;
	return interiorFor(layout, id);
};
const rooms = SEEDS.map((seed) => dragonOf('?whitedragon=on', seed));

describe("the White Dragon's room (#1318)", () => {
	it('is off by default: an Experimental toggle, N9’s counter until it is on', () => {
		expect(pickWhiteDragon('')).toBe(false);
		expect(pickWhiteDragon('?whitedragon=on')).toBe(true);
		const entry = EXPERIMENTS.find((e) => e.param === 'whitedragon');
		expect(entry?.issue).toBe(1318);
		const plain = dragonOf('', 6);
		expect(plain.dragon).toBeUndefined();
		expect(shopFitOf(plain, 0).every((p) => p.item.startsWith('shopfit/'))).toBe(true);
	});

	it('marks only the White Dragon', () => {
		const layout = cityLayout('?whitedragon=on', 6);
		const id = rooms[1]!.id;
		for (let b = 0; b < layout.buildings.length; b += 7)
			if (b !== id) expect(interiorFor(layout, b).dragon).toBeUndefined();
		expect(rooms.every((r) => r.dragon)).toBe(true);
	});

	it('reads as a restaurant: tables, chairs, cups, lanterns, a till and a kitchen', () => {
		for (const inside of rooms) {
			const items = new Set(shopFitOf(inside, 0).map((p) => p.item));
			for (const item of [
				DRAGON_ITEMS.table,
				DRAGON_ITEMS.chair,
				DRAGON_ITEMS.cup,
				DRAGON_ITEMS.lantern,
				DRAGON_ITEMS.till,
				DRAGON_ITEMS.register,
				DRAGON_ITEMS.counter
			])
				expect(items, `building ${inside.id}: ${item}`).toContain(item);
			// One till.
			expect(shopFitOf(inside, 0).filter((p) => p.item === DRAGON_ITEMS.register)).toHaveLength(1);
			// Every kit it draws is loaded with the building.
			const kits = officeKits(inside);
			for (const item of items) {
				if (item === CORD_ITEM) continue;
				expect(kits).toContain(item.split('/')[0]);
			}
		}
	});

	it('keeps the lanes from the street doors to the back clear, its pieces in their units, the office pack out of them', () => {
		for (const inside of rooms) {
			const units = shopUnits(inside, 0);
			const lanes = units.map(laneOf);
			const floor = inside.floors[0]!;
			for (const p of shopFitOf(inside, 0)) {
				expect(inShopUnits(units, p.x, p.z), `${p.item} in a unit`).toBe(true);
				if (!boxOf(p, floor)) continue;
				const f = footprintOf(p.item, p.x, p.z, p.yaw);
				for (const lane of lanes) expect(overlaps(lane, f), `${p.item} in a lane`).toBe(false);
			}
			expect(furnishOfficeFloor(inside, 0).some((p) => inShopUnits(units, p.x, p.z))).toBe(false);
		}
	});

	it('stands its chairs and tables apart, nothing solid inside another', () => {
		for (const inside of rooms) {
			const floor = inside.floors[0]!;
			const solid = shopFitOf(inside, 0).filter((p) => boxOf(p, floor));
			for (let i = 0; i < solid.length; i++)
				for (let j = i + 1; j < solid.length; j++) {
					const a = solid[i]!,
						b = solid[j]!;
					const fa = footprintOf(a.item, a.x, a.z, a.yaw),
						fb = footprintOf(b.item, b.x, b.z, b.yaw);
					expect(overlaps(fa, fb, -0.005), `${a.item} into ${b.item}`).toBe(false);
				}
		}
	});

	it('hangs every lantern over a pilot’s head, its cord to the ceiling in a tall room', () => {
		for (const inside of rooms) {
			const floor = inside.floors[0]!;
			const hung = hungOf(shopFitOf(inside, 0));
			expect(hung.length).toBeGreaterThan(0);
			for (const h of hung) {
				expect(h.lantern.y - floor.y).toBeGreaterThanOrEqual(1.95);
				expect(Math.abs(h.hook.y - floor.ceiling)).toBeLessThan(0.06);
				expect(h.drop).toBeCloseTo(h.hook.y - h.lantern.y, 6);
			}
			const tall = floor.ceiling - floor.y > 5;
			expect(hung.every((h) => !!h.cord === tall)).toBe(true);
		}
		expect(hangOf(1.5)).toBeNull();
		expect(hangOf(3.45)!.cord).toBe(0);
		expect(hangOf(7.45)!.cord).toBeCloseTo(7.45 - 2.3 - lanternHeight(), 6);
	});

	it('is the same every visit', () => {
		const again = dragonOf('?whitedragon=on', 4);
		expect(shopFitOf(again, 0)).toEqual(shopFitOf(rooms[0]!, 0));
	});

	it('draws the cord as core sizes it', () => {
		const g = cordGeometry();
		const spec = PROCEDURAL_ITEMS[CORD_ITEM];
		expect(g.triangleCount).toBe(spec.triangles);
		let lo = Infinity,
			hi = -Infinity,
			wide = 0;
		for (let i = 0; i < g.positions.length; i += 3) {
			lo = Math.min(lo, g.positions[i + 1]!);
			hi = Math.max(hi, g.positions[i + 1]!);
			wide = Math.max(wide, Math.abs(g.positions[i]!) * 2);
		}
		expect(lo).toBeCloseTo(0, 6);
		expect(hi).toBeCloseTo(itemSize(CORD_ITEM)[1], 6);
		expect(wide).toBeCloseTo(itemSize(CORD_ITEM)[0], 6);
	});

	it('swings its lanterns with a hit on the hull, through the room hub, and lets them go', () => {
		const hub = createRoomLanterns();
		const hung = hungOf(shopFitOf(rooms[1]!, 0)).map((h) => h.lantern);
		const swing = new LanternSwing(hung, 1, true);
		const letGo = hub.adopt(swing);
		expect(hub.size).toBe(1);
		hub.shipHit(0, 0);
		hub.step(100);
		expect(swing.swinging().size).toBe(hung.length);
		hub.reset();
		expect(swing.swinging().size).toBe(0);
		letGo();
		expect(hub.size).toBe(0);
		hub.shipHit(0, 0);
		expect(swing.swinging().size).toBe(0);
	});
});
