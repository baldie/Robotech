// The slower cases of roofCar.test.ts, moved out of the edit loop (#2713).
import { describe, expect, it } from 'vitest';
import { drivableCars } from '../drive/drive';
import { dressCity } from './dressing';
import { isCar } from './kits';
import type { CityLayout } from './layout';
import { placeRect } from './prefabs';
import { ROOF_BAY, ROOF_CAR_TOP } from './roofCar';
import { garageOf, layouts } from './roofCar.checks';

describe('the roof car (#1857)', () => {
	it('leaves every other car of the city as it was', () => {
		for (const layout of layouts) {
			const dressing = dressCity(layout, { lowPower: false });
			const scaled = drivableCars(dressing).filter((c) => c.topScale !== undefined);
			expect(scaled).toHaveLength(1);
			expect(scaled[0]!.topScale).toBe(ROOF_CAR_TOP);
			// The rest of the dressing is what it was with no garage at all: the roof car comes last.
			const noGarage = {
				...layout,
				buildings: layout.buildings.map((b) =>
					b.prefab?.id === 'parking_garage' ? { ...b, prefab: { ...b.prefab, id: 'bank' } } : b
				)
			} as CityLayout;
			const without = dressCity(noGarage, { lowPower: false });
			expect(dressing.slice(0, -1)).toEqual(without);
		}
	});
});

describe('the roof car (#1857)', () => {
	it('parks exactly one car on the garage roof of every city', () => {
		for (const layout of layouts) {
			const g = garageOf(layout);
			const roof = placeRect({ x0: -10, x1: 10, z0: -16, z1: 16 }, g.x, g.z, g.yaw);
			const onRoof = dressCity(layout, { lowPower: false }).filter(
				(p) =>
					isCar(p.item) &&
					p.y > g.y + 5 &&
					p.x > roof.x0 &&
					p.x < roof.x1 &&
					p.z > roof.z0 &&
					p.z < roof.z1
			);
			expect(onRoof).toHaveLength(1);
			expect(onRoof[0]!.y).toBeCloseTo(g.y + ROOF_BAY.top, 6);
			expect(onRoof[0]!.topScale).toBe(ROOF_CAR_TOP);
		}
	});
});
