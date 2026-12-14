import { describe, expect, it } from 'vitest';
import { createInteriors, type Plan } from './interior';
import type { Archetype } from './layout';
import { macrossCity } from './levels';
import { planOfficeFloor } from './office';
import { HOME_USES, isHomeFloor } from './rooms';
import { checkDoorsReach, checkHomeFloor, checkShell, newRoomTally } from './rooms.checks';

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
