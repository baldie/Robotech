// What a garage and a truck stand on is worked out once (#3414): a Shock Trooper under the
// ground asks it dozens of times a step, and neither ever moves. The answers are the plain ones.
import { describe, expect, it } from 'vitest';
import { seeded } from '../breach/random';
import { atGarage, GARAGE, garageApron, garagePlan, rectFrom, within } from './garage';
import { townOf } from './scout.checks';
import { atTruck, TRUCK, truckApron, truckPlan } from './trucks';

const { sim } = townOf(5);
const garages = sim.layout.garages ?? [];
const trucks = sim.layout.trucks ?? [];

describe('the ground the garages and trucks take up (#3414)', () => {
	it('is worked out once each', () => {
		expect(garages.length).toBeGreaterThan(0);
		expect(trucks.length).toBeGreaterThan(0);
		for (const g of garages) {
			expect(garagePlan(g)).toBe(garagePlan(g));
			expect(garageApron(g)).toBe(garageApron(g));
			expect(garagePlan({ ...g, x: g.x + 1 }).x0).toBeCloseTo(garagePlan(g).x0 + 1);
		}
		for (const t of trucks) {
			expect(truckPlan(t)).toBe(truckPlan(t));
			expect(truckApron(t)).toBe(truckApron(t));
		}
	});

	it('is the same ground, asked anywhere', () => {
		const [wide, deep] = [GARAGE.wide / 2, GARAGE.deep / 2];
		const long = TRUCK.long / 2;
		const rnd = seeded(3);
		let on = 0;
		for (let k = 0; k < 4000; k++) {
			const near = k % 2 ? garages[k % garages.length]! : trucks[k % trucks.length]!;
			const [x, z] = [near.x + (rnd() - 0.5) * 40, near.z + (rnd() - 0.5) * 40];
			const by = (k % 3) - 0.5;
			const garage = garages.some(
				(g) =>
					within(rectFrom(g, [-wide, wide + GARAGE.awning.out], [-deep, deep]), x, z, by) ||
					within(rectFrom(g, [-wide, wide], [deep, deep + GARAGE.apron]), x, z, by)
			);
			const truck = trucks.some((t) => {
				const { pole } = t;
				const r = rectFrom(t, [-TRUCK.wide / 2, TRUCK.wide / 2], [-long, long]);
				const { half } = TRUCK.pole;
				const plan = {
					x0: Math.min(r.x0, pole.x - half),
					x1: Math.max(r.x1, pole.x + half),
					z0: Math.min(r.z0, pole.z - half),
					z1: Math.max(r.z1, pole.z + half)
				};
				const apron = TRUCK.apronWide / 2;
				return (
					within(plan, x, z, by) ||
					within(rectFrom(t, [-apron, apron], [long, long + TRUCK.apron]), x, z, by)
				);
			});
			expect(atGarage(garages, x, z, by), `${k}`).toBe(garage);
			expect(atTruck(trucks, x, z, by), `${k}`).toBe(truck);
			if (garage || truck) on++;
		}
		expect(on).toBeGreaterThan(200);
	});
});
