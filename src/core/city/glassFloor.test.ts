import { describe, expect, it } from 'vitest';
import { box } from '../collision/proxy';
import { floorIndex } from '../collision/floor';
import { expectGlassOnFloor, glassFloorCity, ON_FLOOR } from './glassFloor.checks';
import { Debris, GLASS, flakeCorners, settle, type Pane } from './glass';

// Broken glass lands on the real floor under it (#1039), on a seeded sample:
// one city's every outdoor flight. glassFloor.sweep.test.ts runs every seed.

/** A stair of five treads up +x, 0.35 m deep and 0.17 m a riser, on a street at 0. */
const stair = () => [
	box({ x: 0, y: -0.5, z: 0 }, { x: 50, y: 0.5, z: 50 }),
	...Array.from({ length: 5 }, (_, k) =>
		box(
			{ x: 0.175 + k * 0.35, y: ((k + 1) * 0.17) / 2, z: 0 },
			{ x: 0.175, y: ((k + 1) * 0.17) / 2, z: 2 }
		)
	)
];

/** A ramp up +x: 4 m long, 1 m rise, its top slanting down toward -x. */
const ramp = () => [
	box({ x: 0, y: -0.5, z: 0 }, { x: 50, y: 0.5, z: 50 }),
	{
		...box({ x: 2, y: 0.5, z: 0 }, { x: 2, y: 0.5, z: 2 }),
		slope: { axis: 'x' as const, sign: -1 as const, drop: 1 }
	}
];

describe('a flake laid on the floor (#1039)', () => {
	it('lies flat on a tread, and is shrunk onto its own tread rather than straddle an edge', () => {
		const floor = floorIndex(stair());
		let placed = 0,
			shrunk = 0;
		for (let n = 0; n < 200; n++) {
			const seed = (n * 0.618) % 1;
			const x = 0.05 + ((n * 0.37) % 1.7);
			const ground = floor.below(x, 2, 0.3);
			const laid = settle(floor, x, ground, 0.3, 0.4, seed);
			if (!laid) continue;
			if (laid.size < 0.4) shrunk++;
			placed++;
			flakeCorners(seed, laid.size).forEach(([dx, dz], k) => {
				const under = floor.below(x + dx, laid.corners[k]! - GLASS.lift + ON_FLOOR, 0.3 + dz);
				expect(Math.abs(under - (laid.corners[k]! - GLASS.lift))).toBeLessThanOrEqual(ON_FLOOR);
			});
			// On a stair, every corner on the one tread: flat.
			expect(Math.max(...laid.corners) - Math.min(...laid.corners)).toBeLessThan(1e-6);
		}
		// Most are laid, some of them shrunk onto their tread.
		expect(placed).toBeGreaterThan(100);
		expect(shrunk).toBeGreaterThan(0);
	});

	it('tilts to a ramp’s slope', () => {
		const floor = floorIndex(ramp());
		const ground = floor.below(2, 3, 0);
		expect(ground).toBeCloseTo(0.5, 6);
		const laid = settle(floor, 2, ground, 0, 0.4, 0.1)!;
		expect(laid.size).toBeCloseTo(0.4, 6);
		flakeCorners(0.1, laid.size).forEach(([dx], k) => {
			expect(laid.corners[k]).toBeCloseTo(0.5 + dx / 4 + GLASS.lift, 4);
		});
	});

	it('brings shards down on each tread, not at the street under the pane', () => {
		const floor = floorIndex(stair());
		const debris = new Debris({ lowPower: false });
		debris.floor = floor;
		const pane: Pane = {
			id: 'test',
			x: 0.9,
			y: 3,
			z: 0,
			along: [1, 0],
			out: [0, 1],
			width: 1.6,
			height: 1,
			shop: true,
			ground: 0,
			variant: 0,
			seed: 0
		};
		for (let k = 0; k < 6; k++) debris.burst({ pane, at: 0, force: 0.05, distance: 0 });
		for (let t = 0; t < 5000; t += 16) debris.step(16);
		const g = debris.glitter;
		const heights = new Set<string>();
		for (const i of g.take()) {
			const under = floor.below(g.x[i]!, g.y[i]! - GLASS.lift + ON_FLOOR, g.z[i]!);
			expect(Math.abs(under - (g.y[i]! - GLASS.lift))).toBeLessThanOrEqual(ON_FLOOR);
			heights.add(under.toFixed(2));
		}
		// The treads and the street beside them, not one fixed height.
		expect(heights.size).toBeGreaterThan(3);
	});
});

describe('broken glass over every outdoor flight of a city (#1039)', () => {
	it('seed 3: every flake within a few cm of the floor under it, some on the steps', () => {
		expectGlassOnFloor(glassFloorCity(3));
	}, 30_000);
});
