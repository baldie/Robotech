import { describe, expect, it } from 'vitest';
import type { Rect } from '../city/layout';
import { LAYER } from '../world/layers';
import { OPEN_GROUND, openGround, openGroundOf, type OpenGround, type Spot } from './openGround';
import { apart, townOf } from './scout.checks';

/** How near the line a→b comes to `r` on plan, by walking it. */
function nearest(r: Rect, a: Spot, b: Spot): number {
	const n = Math.max(1, Math.ceil(apart(a, b) / 0.25));
	let least = Infinity;
	for (let k = 0; k <= n; k++) {
		const x = a.x + ((b.x - a.x) * k) / n;
		const z = a.z + ((b.z - a.z) * k) / n;
		const dx = Math.max(r.x0 - x, 0, x - r.x1);
		const dz = Math.max(r.z0 - z, 0, z - r.z1);
		least = Math.min(least, Math.max(dx, dz));
	}
	return least;
}
const lengthOf = (from: Spot, way: readonly Spot[]) =>
	way.reduce((d, p, k) => d + apart(p, k ? way[k - 1]! : from), 0);

describe('getting about on open ground (#2895)', () => {
	it.each([5, 1, 42])(
		'goes from anywhere to anywhere, clear of every house and trunk (seed %i)',
		(seed) => {
			const { world, ground } = townOf(seed);
			const spots = world.places.rounds;
			expect(spots.length).toBeGreaterThan(30);
			let bent = 0;
			for (let i = 0; i < spots.length; i++)
				for (const j of [(i + 7) % spots.length, (i * 5 + 3) % spots.length]) {
					if (i === j) continue;
					const [a, b] = [spots[i]!, spots[j]!];
					const way = ground.way(a, b);
					expect(apart(way.at(-1)!, b), `${i} to ${j} gets there`).toBeLessThan(0.01);
					if (way.length > 1) bent++;
					// Round what is in the way, and not round the town.
					expect(lengthOf(a, way), `${i} to ${j}`).toBeLessThan(apart(a, b) * 1.6 + 30);
					way.forEach((p, k) => {
						for (const r of ground.standing)
							expect(nearest(r, k ? way[k - 1]! : a, p), `${i} to ${j}`).toBeGreaterThan(
								OPEN_GROUND.body - 0.01
							);
					});
				}
			expect(bent).toBeGreaterThan(10);
		}
	);

	it('goes round houses and trunks, and climbs over the cars', () => {
		const { sim, ground } = townOf(5);
		expect(ground.standing.filter((s) => s.building !== undefined).length).toBe(
			sim.layout.buildings.length
		);
		const cars = sim.world.boxes.filter((e) => e.layers & LAYER.CAR);
		expect(cars.length).toBeGreaterThan(0);
		for (const { box } of cars) {
			const { x, z } = box.center;
			expect(ground.height(x, z)).toBeCloseTo(box.center.y + box.half.y, 1);
		}
		const trunk = sim.world.boxes.find((e) => e.layers & LAYER.POST && e.box.half.y > 2)!;
		const { x, z } = trunk.box.center;
		expect(ground.straight({ x: x - 6, z }, { x: x + 6, z })).toBe(false);
	});

	it('puts a spot inside a house out at its nearest side, and walks over the house once it is down', () => {
		const { sim } = townOf(5);
		const { lot } = sim.layout.buildings[0]!;
		const z = (lot.z0 + lot.z1) / 2;
		const [a, b] = [
			{ x: lot.x0 - 8, z },
			{ x: lot.x1 + 8, z }
		];
		// Alone, so nothing else is in the way.
		const only = sim.world.boxes.filter((e) => e.building === 0);
		const stood: OpenGround = openGround(sim.layout, only);
		expect(stood.free({ x: lot.x0 + 1, z }).x).toBeLessThan(lot.x0 - OPEN_GROUND.body);
		expect(stood.straight(a, b)).toBe(false);
		const down = openGround(sim.layout, only, [0]);
		expect(down.straight(a, b)).toBe(true);
		expect(down.height((lot.x0 + lot.x1) / 2, z)).toBeGreaterThan(0.5);
		// ...and the town's own ground follows the word of what has fallen.
		const { world, layout } = sim;
		expect(openGroundOf(layout, world, (k) => k === 0).standing.length).toBe(
			openGroundOf(layout, world).standing.length - 1
		);
	});
});
