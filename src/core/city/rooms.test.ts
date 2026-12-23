import { describe, expect, it } from 'vitest';
import { HOMES, isHome } from './homes';
import { createInteriors } from './interior';
import { ITEM_SIZES, ROOM_PIECES, ROOM_SHELL } from './kits';
import { macrossCity } from './levels';
import { furnishOfficeFloor, officeKits, planOfficeFloor, planOfficeWithin } from './office';
import { HOME_USES, isHomeFloor, roomItem } from './rooms';
import {
	checkDoorsReach,
	checkHomeFloor,
	checkShell,
	city,
	newRoomTally,
	SAMPLE
} from './rooms.checks';
import { floorFor, shellItem } from './roomShell';

describe('furnished flats (#1290)', () => {
	it('marks only low buildings off the boulevard homes, about half of them, and none with `?rooms=old`', () => {
		const boulevard = city.streets.find((s) => s.median > 0)!;
		let homes = 0,
			low = 0;
		city.buildings.forEach((b, id) => {
			const top = Math.max(...b.parts.map((p) => p.y1)) - b.parts[0]!.y0;
			const home = isHome(city, id);
			if (home) {
				homes++;
				expect(top).toBeLessThanOrEqual(HOMES.tallest);
				const near = Math.min(Math.abs(b.lot.z0 - boulevard.at), Math.abs(b.lot.z1 - boulevard.at));
				expect(near - boulevard.width / 2).toBeGreaterThanOrEqual(HOMES.offBoulevard);
			}
			if (top <= HOMES.tallest) low++;
		});
		expect(homes).toBeGreaterThan(low * 0.2);
		expect(homes).toBeLessThan(low * 0.7);
		expect(SAMPLE.length).toBe(6);
	});

	it('draws from the rooms kit, whose pieces all have sizes', () => {
		for (const p of ROOM_PIECES) expect(ITEM_SIZES[roomItem(p)], p).toBeDefined();
		for (const inside of SAMPLE) expect(officeKits(inside)).toContain('rooms');
		expect(officeKits({})).not.toContain('rooms');
	});

	it('lays out any plan forced to any use, keeping its doors and discs clear', () => {
		const bad: string[] = [];
		const tally = newRoomTally();
		const inside = SAMPLE[0]!;
		for (const use of HOME_USES)
			for (let k = 0; k < Math.min(inside.floors.length, 3); k++) {
				const plan = planOfficeFloor(inside, k, use);
				checkHomeFloor(inside, k, plan, bad, tally, ` as ${use}`);
				checkDoorsReach(inside, k, plan.placements, bad, ` as ${use}`);
			}
		expect(bad).toEqual([]);
	});

	it('finishes every flat (#1313): walls clad on partitions clear of doorways, floors off the core and wells, sills under panes', () => {
		const bad: string[] = [];
		const seen = { walls: 0, floors: 0, sills: 0 };
		for (const inside of SAMPLE)
			inside.floors.forEach((floor, k) => {
				if (!isHomeFloor(inside, floor)) return;
				const n = checkShell(inside, k, planOfficeFloor(inside, k).placements, bad);
				seen.walls += n.walls;
				seen.floors += n.floors;
				seen.sills += n.sills;
			});
		expect(bad).toEqual([]);
		expect(seen.walls).toBeGreaterThan(40);
		expect(seen.floors).toBeGreaterThan(100);
		expect(seen.sills).toBeGreaterThan(40);
		for (const p of ROOM_SHELL) expect(ITEM_SIZES[shellItem(p)], p).toBeDefined();
	});

	it('lays each room’s floor for its use: tiles in a kitchen, wood elsewhere', () => {
		const inside = SAMPLE[0]!;
		const k = inside.floors.findIndex((f) => isHomeFloor(inside, f));
		for (const use of HOME_USES) {
			const tiles = planOfficeFloor(inside, k, use).placements.filter(
				(p) => p.item === floorFor('kitchen') || p.item === floorFor('living')
			);
			expect(tiles.length, use).toBeGreaterThan(0);
			expect(new Set(tiles.map((p) => p.item)), use).toEqual(new Set([floorFor(use)]));
		}
	});

	it('is the same every visit', () => {
		const inside = SAMPLE[1]!;
		const k = inside.floors.findIndex((f) => isHomeFloor(inside, f));
		const fresh = createInteriors(city, 4).interiorFor(inside.id);
		expect(planOfficeFloor(fresh, k).placements).toEqual(planOfficeFloor(inside, k).placements);
	});
});

describe('a home floor planned a slice at a time (#1619)', () => {
	it('a room a slice, never the whole floor in one: the same plan as at once', () => {
		const city = macrossCity(5);
		const fresh = createInteriors(city);
		const again = createInteriors(city);
		const id = city.buildings.findIndex((_, i) => {
			const f = fresh.interiorFor(i).floors[1];
			return !!f && isHomeFloor(fresh.interiorFor(i), f);
		});
		expect(id).toBeGreaterThanOrEqual(0);
		const inside = fresh.interiorFor(id);
		let slices = 1;
		while (!planOfficeWithin(inside, 1, -Infinity)) slices++;
		const rooms = planOfficeFloor(again.interiorFor(id), 1);
		expect(slices).toBeGreaterThan(rooms.uses.size);
		expect(furnishOfficeFloor(inside, 1)).toEqual(furnishOfficeFloor(again.interiorFor(id), 1));
	});
});
