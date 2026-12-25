import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import { TRUCK, truckPlan, type Truck } from '../../core/earth/trucks';
import { auditShadows } from '../shadowPolicy';
import { CITY_LOOK } from './looks';
import { createTruckView } from './truckView';

const EYE = { x: 0, y: 2, z: -6 };
const AT: Truck[] = [
	{ x: 10, z: 20, yaw: 0, pole: { x: 12, z: 22 } },
	{ x: -30, z: 5, yaw: Math.PI / 2, pole: { x: -28, z: 7 } }
];

describe('the trucks, drawn (#2903)', () => {
	it('stand on their own plans under a blue light, cast, and open the one that opens alone', () => {
		const scene = new Scene(new NullEngine());
		const view = createTruckView(scene, AT, CITY_LOOK);
		expect(view, 'a view').not.toBeNull();
		const named = (name: string) => view!.meshes.find((m) => m.name === name)!;
		view!.frame({ gates: [0, 0] }, EYE);
		expect(auditShadows(scene)).toEqual([]);
		const span = (name: string) => {
			const m = named(name);
			m.computeWorldMatrix(true);
			const { minimumWorld: lo, maximumWorld: hi } = m.getBoundingInfo().boundingBox;
			return { lo, hi };
		};
		for (const [k, t] of AT.entries()) {
			const { lo, hi } = span(`Truck tailgate ${k}`);
			const plan = truckPlan(t);
			// Shut, it stands on the bed's edge, up across the back.
			expect(lo.y).toBeCloseTo(TRUCK.bed, 1);
			expect(hi.y).toBeGreaterThan(TRUCK.bed + 0.7);
			for (const [v, a, b] of [
				[lo.x, plan.x0, plan.x1],
				[hi.x, plan.x0, plan.x1],
				[lo.z, plan.z0, plan.z1],
				[hi.z, plan.z0, plan.z1]
			] as const) {
				expect(v).toBeGreaterThanOrEqual(a - 0.1);
				expect(v).toBeLessThanOrEqual(b + 0.1);
			}
		}
		view!.frame({ gates: [0, 1] }, EYE);
		expect(span('Truck tailgate 0').lo.y).toBeCloseTo(TRUCK.bed, 1);
		// Down, it hangs under the bed, clear of the ground.
		expect(span('Truck tailgate 1').hi.y).toBeLessThan(TRUCK.bed + 0.1);
		expect(span('Truck tailgate 1').lo.y).toBeGreaterThanOrEqual(0);
		expect(named('Truck shutter 1').scaling.y).toBeLessThan(0.1);
		expect(span('Trucks: blue lights').hi.y).toBeGreaterThan(TRUCK.pole.tall - 1);
		view!.dispose();
	});
});
