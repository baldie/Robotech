import { describe, expect, it } from 'vitest';
import { EXPERIMENTS } from '../experiments';
import { isHome } from './homes';
import { createInteriors, type Plan } from './interior';
import type { Archetype } from './layout';
import { macrossCity } from './levels';
import { furnishOfficeFloor, planOfficeFloor } from './office';
import { HOME_USES, isHomeFloor } from './rooms';
import {
	checkDoorsReach,
	checkHomeFloor,
	checkShell,
	KEY_PIECE,
	newRoomTally,
	SAMPLE
} from './rooms.checks';
import { cityLayout } from './simCity';

describe('furnished flats, every home on another seed (#1290; seed 5 is the forced matrix below)', () => {
	for (const seed of [11])
		it(`seed ${seed}: every flat laid out for its use, clear of doors and windows, every door reaching the stair`, () => {
			const city = macrossCity(seed);
			const interiors = createInteriors(city, 16);
			const bad: string[] = [];
			const tally = newRoomTally();
			for (let id = 0; id < city.buildings.length; id++) {
				const inside = interiors.interiorFor(id);
				if (!inside.home) continue;
				inside.floors.forEach((floor, k) => {
					if (!isHomeFloor(inside, floor)) return;
					const plan = planOfficeFloor(inside, k);
					checkHomeFloor(inside, k, plan, bad, tally);
					checkDoorsReach(inside, k, plan.placements, bad);
					checkShell(inside, k, plan.placements, bad);
				});
			}
			expect(bad).toEqual([]);
			expect(tally.floors).toBeGreaterThan(50);
			for (const use of HOME_USES)
				expect((tally.keyed.get(use) ?? 0) / (tally.rooms.get(use) ?? 1), use).toBeGreaterThan(0.8);
			// Bedrooms with no bed stay near main's count (#2376, PR #2398): 41 of
			// 2,421 before the round-tower walkway rule, 47 with it, 96 when it
			// wrongly held beds off every straight outer wall too.
			const bedrooms = tally.rooms.get('bedroom') ?? 0;
			const bedless = bedrooms - (tally.keyed.get('bedroom') ?? 0);
			expect(bedless, `${bedless} of ${bedrooms} bedrooms with no bed`).toBeLessThanOrEqual(
				Math.ceil(bedrooms * 0.022)
			);
		}, 600_000);

	it('every plan times every use times every archetype: doors, discs and windows kept clear', () => {
		const city = macrossCity(5);
		const interiors = createInteriors(city, 16);
		const bad: string[] = [];
		const tally = newRoomTally();
		// One building of each archetype and each plan seen, its first floor of that plan.
		const seen = new Set<string>();
		for (let id = 0; id < city.buildings.length; id++) {
			const arch: Archetype = city.buildings[id]!.archetype;
			const inside = interiors.interiorFor(id);
			inside.floors.forEach((floor, k) => {
				const plan: Plan = floor.plan;
				const key = `${arch}/${plan}`;
				if (seen.has(key)) return;
				seen.add(key);
				for (const use of HOME_USES) {
					const p = planOfficeFloor(inside, k, use);
					checkHomeFloor(inside, k, p, bad, tally, ` (${key}) as ${use}`);
					checkDoorsReach(inside, k, p.placements, bad, ` (${key}) as ${use}`);
					checkShell(inside, k, p.placements, bad, ` (${key}) as ${use}`);
				}
			});
		}
		expect(bad).toEqual([]);
		expect(seen.size).toBeGreaterThan(12);
	}, 600_000);
});

describe('furnished flats (#1290)', () => {
	it('is the only way: no Experimental entry, no URL word (#1485)', () => {
		expect(EXPERIMENTS.some((e) => e.param === 'rooms')).toBe(false);
		// A stale `?rooms=old` link does nothing: the city has its homes.
		const homes = (search: string) => {
			const layout = cityLayout(search, 3);
			return layout.buildings.filter((_, id) => isHome(layout, id)).length;
		};
		expect(homes('?rooms=old')).toBe(homes(''));
		expect(homes('')).toBeGreaterThan(0);
	});

	it('lays every room out for its use: against the walls, in groups, clear of doors and windows', () => {
		const bad: string[] = [];
		const tally = newRoomTally();
		let doors = 0;
		for (const inside of SAMPLE)
			inside.floors.forEach((floor, k) => {
				if (!isHomeFloor(inside, floor)) return;
				const plan = planOfficeFloor(inside, k);
				checkHomeFloor(inside, k, plan, bad, tally);
				doors += checkDoorsReach(inside, k, plan.placements, bad);
			});
		expect(bad).toEqual([]);
		expect(doors).toBeGreaterThan(20);
		// Each use is common, and most of its rooms get the piece that makes them that room.
		for (const use of HOME_USES) {
			const n = tally.rooms.get(use) ?? 0;
			expect(n, use).toBeGreaterThan(3);
			expect((tally.keyed.get(use) ?? 0) / n, `${use}: ${KEY_PIECE[use]}`).toBeGreaterThan(0.75);
		}
	});
});

describe('furnished flats (#1290)', () => {
	it('furnishes a home’s corridor floors as flats, and its other floors as offices', () => {
		for (const inside of SAMPLE)
			inside.floors.forEach((floor, k) => {
				const items = furnishOfficeFloor(inside, k);
				const flat = isHomeFloor(inside, floor);
				expect(flat).toBe(floor.plan === 'corridor' && floor.level > 0);
				if (flat) expect(items.every((p) => p.item.startsWith('rooms/'))).toBe(true);
				else expect(items.some((p) => p.item.startsWith('rooms/'))).toBe(false);
			});
	});
});
