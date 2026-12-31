// What trucks.test.ts (a few seeds) and trucks.sweep.test.ts (many) both hold the trucks to (#2903).
import { expect } from 'vitest';
import { reachOf } from '../collision/reach';
import { LAYER } from '../world/layers';
import { fallenBox } from '../worldStep';
import { garageApron, garagePlan, within } from './garage';
import { openGround } from './openGround';
import { apart as gap } from './town.checks';
import { apart, townOf } from './scout.checks';
import { TRUCK, truckApron, truckBoxes, truckPlan, truckTail } from './trucks';

/** Towns whose main street has no room for a stop near the start (#4215): every one of seeds 0 to 299 (116 only on Node 22). */
export const CROWDED: readonly number[] = [28, 34, 83, 98, 116, 140, 185, 249, 298];

/** The trucks of `seed`'s town: spread out, clear of all that stands or could fall, and in reach. */
export function checkTrucks(seed: number): void {
	const { sim } = townOf(seed);
	const { layout } = sim;
	const trucks = layout.trucks ?? [];
	expect(trucks.length, `seed ${seed}, trucks`).toBe(TRUCK.count);
	const boxes = sim.world.boxes;
	const solid = LAYER.BUILDING | LAYER.STRUCTURE | LAYER.CAR | LAYER.POST | LAYER.DRESSING;
	const start = sim.spawn.position;
	trucks.forEach((t, k) => {
		const at = `seed ${seed}, truck ${k}`;
		const plan = truckPlan(t);
		const apron = truckApron(t);
		const { body, pole } = truckBoxes(t);
		const own = new Set<string>([...body, pole!].map((b) => JSON.stringify(b)));
		const inIt = boxes.filter(({ box: b, layers }) => {
			if (!(layers & solid)) return false;
			const r = reachOf(b);
			if (r.x > 100 || r.z > 100) return false;
			return [plan, apron].some(
				(a) =>
					b.center.x + r.x > a.x0 + 0.01 &&
					b.center.x - r.x < a.x1 - 0.01 &&
					b.center.z + r.z > a.z0 + 0.01 &&
					b.center.z - r.z < a.z1 - 0.01
			);
		});
		// Its own body and its pole are all that stands there.
		expect(inIt.length, `${at}, what stands in or behind it`).toBe(own.size);
		for (const { box: b } of inIt) expect(own.has(JSON.stringify(b)), at).toBe(true);
		// No house comes down on it, nor on whoever stands behind it.
		layout.buildings.forEach((_, id) => {
			const f = fallenBox(layout, id)!;
			for (const r of [plan, apron])
				for (const x of [r.x0, (r.x0 + r.x1) / 2, r.x1])
					for (const z of [r.z0, (r.z0 + r.z1) / 2, r.z1])
						expect(within(f, x, z, 2), `${at}, under house ${id}`).toBe(false);
		});
		(layout.garages ?? []).forEach((g, j) => {
			if (j === k) {
				// Paired at the same roadside stop (#3435): side by side, neither's footprint or apron in the other's way.
				expect(apart(t, g), `${at}, paired with garage ${k}`).toBeLessThan(12);
				expect(gap(plan, garagePlan(g)), `${at}, clear of its garage`).toBeGreaterThan(0);
				expect(gap(apron, garageApron(g)), `${at}, apron clear of garage apron`).toBeGreaterThan(0);
			} else {
				for (const r of [garagePlan(g), garageApron(g)])
					expect(Math.min(gap(plan, r), gap(apron, r)), `${at}, off garage ${j}`).toBeGreaterThan(
						1
					);
			}
		});
		for (const [j, o] of trucks.entries())
			if (j > k) expect(apart(t, o), `${at} and ${j}`).toBeGreaterThan(80);
		expect(apart(t, start), `${at}, from the start`).toBeGreaterThan(20);
	});
	// The first is met early on, down the street the pilot starts on or just round its first corner (#4215).
	const [main] = layout.streets;
	const offMain = Math.abs(trucks[0]!.z - main!.at);
	expect(apart(trucks[0]!, start), `seed ${seed}, the first`).toBeLessThan(130);
	expect(offMain, `seed ${seed}, by the main street`).toBeLessThan(
		CROWDED.includes(seed) ? 50 : 13
	);
	// Whatever has come down, one can walk up to each.
	const all = layout.buildings.map((_, id) => id);
	for (const fallen of [[], all]) {
		const ground = openGround(layout, boxes, fallen);
		trucks.forEach((t, k) => {
			const to = truckTail(t, 4);
			const end = ground.way(start, to).at(-1) ?? start;
			expect(apart(end, to), `seed ${seed}, to truck ${k}, down: ${fallen.length}`).toBeLessThan(
				0.1
			);
		});
	}
}
