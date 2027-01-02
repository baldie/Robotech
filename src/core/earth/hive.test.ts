// The Invid hive's place and its crater (#4365): two seeds here, ten in hive.sweep.test.ts.
// What a run does with it is core/net/hive.test.ts's.
import { describe, expect, it } from 'vitest';
import {
	checkChamber,
	checkHive,
	checkPods,
	checkSneak,
	checkWalks,
	hiveTown
} from './hive.checks';
import { layHive } from './hive';
import { townLayout } from './town';

describe('the Invid hive, laid (#4365)', () => {
	it('stands inside the ruins with a way to creep up on it', () => {
		for (const seed of [5, 7]) checkHive(seed);
	});

	it('has a rim to climb or go in through, and a dome that stops you', () => checkWalks(5));

	it('is one big chamber inside, with two ways in (#4366)', () => checkChamber(5));

	it('has a pod to wake anywhere round it, with room before each (#4502)', () => {
		for (const seed of [5, 7]) checkPods(seed);
	});

	it('gives every piece of it an outline on the ground, in sixty towns (#4366)', () => {
		for (let seed = 1; seed <= 60; seed++)
			for (const { box, plan } of layHive(seed, { x: -100, z: -280 }).hive.built) {
				const where = `seed ${seed}: the piece at ${box.center.x.toFixed(1)}, ${box.center.y.toFixed(1)}`;
				expect(plan!.length, where).toBeGreaterThan(2);
				const area = plan!.reduce((sum, a, k) => {
					const b = plan![(k + 1) % plan!.length]!;
					return sum + (a.x * b.z - b.x * a.z) / 2;
				}, 0);
				expect(area, where).toBeGreaterThan(0.01);
			}
	});

	it('lets you creep in through the flowers unseen, until a shot', () => checkSneak(5, 0));

	it('moves between towns, and is the same for the same one', () => {
		const at = [1, 2, 3].map((s) => townLayout(s, false, true, true, false, true).hive!);
		expect(new Set(at.map((h) => `${h.x}:${h.z}`)).size).toBe(3);
		const again = townLayout(1, false, true, true, false, true);
		expect(again.hive).toEqual(at[0]);
	});

	it('moves none of the streets or houses', () => {
		const [on, off] = [hiveTown(5).sim.layout, townLayout(5)];
		expect(on.streets).toEqual(off.streets);
		const houses = (l: typeof off) => l.buildings.filter((b) => !b.prefab).map((b) => b.lot);
		expect(houses(on)).toEqual(houses(off));
		expect(off.hive).toBeUndefined();
	});
});
