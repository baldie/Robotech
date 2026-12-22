import { describe, expect, it } from 'vitest';
import type { Building, CityLayout } from '../city/layout';
import { createRadarPlanner, pickRadarMap, streetShapes } from './radarPlan';

/** A layout of one street along x at z = 0, 10 m wide, and two buildings: one by it, one far off. */
const building = (x0: number, z0: number): Building =>
	({
		lot: { x0, x1: x0 + 20, z0, z1: z0 + 20 },
		parts: [{ x0, x1: x0 + 20, z0, z1: z0 + 20 }]
	}) as unknown as Building;
const layout = {
	streets: [{ axis: 'x', at: 0, width: 10, median: 0, from: -500, to: 500 }],
	buildings: [building(10, 10), building(900, 900)],
	ways: [
		{
			kind: 'avenue',
			path: [
				{ x: 0, z: -50 },
				{ x: 0, z: -400 }
			],
			width: 20,
			median: 0,
			lanes: 2,
			crossings: [],
			medianRuns: []
		}
	]
} as unknown as CityLayout;
const everyBuilding = () => [0, 1];

describe('the enlarged radar map (#1236)', () => {
	it('takes the grid streets and the ways kerb to kerb', () => {
		const s = streetShapes(layout);
		expect(s).toHaveLength(2);
		expect(s[0]).toMatchObject({ x0: -500, x1: 500, z0: -5, z1: 5 });
		expect(s[1]).toMatchObject({ x0: -10, x1: 10, z0: -400, z1: -50 });
	});

	it('draws heading-up in scope radii, as the contacts are', () => {
		const plan = createRadarPlanner(layout, everyBuilding)({ x: 0, z: 0 }, 0, 60);
		// Facing +z: the building at x 10..30, z 10..30 is ahead and to the right.
		expect(plan.buildings).toHaveLength(1);
		const xs = plan.buildings[0]!.map(([r]) => r);
		const zs = plan.buildings[0]!.map(([, a]) => a);
		expect(Math.min(...xs)).toBeCloseTo(10 / 60, 9);
		expect(Math.max(...zs)).toBeCloseTo(30 / 60, 9);
		// Turned to face +x, it is ahead and to the left.
		const turned = createRadarPlanner(layout, everyBuilding)({ x: 0, z: 0 }, Math.PI / 2, 60);
		const r = turned.buildings[0]!.map(([right]) => right);
		const a = turned.buildings[0]!.map(([, ahead]) => ahead);
		expect(Math.max(...r)).toBeLessThan(0);
		expect(Math.min(...a)).toBeCloseTo(10 / 60, 9);
	});

	it('shows more as the range grows, at the same metres a radius', () => {
		const plan = createRadarPlanner(layout, everyBuilding);
		expect(plan({ x: 0, z: 0 }, 0, 40).streets).toHaveLength(1);
		const wide = plan({ x: 0, z: 0 }, 0, 120);
		expect(wide.streets).toHaveLength(2);
		const near = plan({ x: 0, z: 0 }, 0, 40).buildings[0]!;
		const far = wide.buildings[0]!;
		near.forEach(([r, a], i) => {
			expect(far[i]![0] * 120).toBeCloseTo(r * 40, 9);
			expect(far[i]![1] * 120).toBeCloseTo(a * 40, 9);
		});
	});

	it('leaves out what is not standing, and what is out of range', () => {
		expect(createRadarPlanner(layout, () => [])({ x: 0, z: 0 }, 0, 60).buildings).toHaveLength(0);
		expect(createRadarPlanner(layout, everyBuilding)({ x: 0, z: 0 }, 0, 60).buildings).toHaveLength(
			1
		);
	});

	it('ships on; ?radarmap=off takes it away', () => {
		expect(pickRadarMap('')).toBe(true);
		expect(pickRadarMap('?radarmap=on')).toBe(true);
		expect(pickRadarMap('?radarmap=off')).toBe(false);
	});
});
