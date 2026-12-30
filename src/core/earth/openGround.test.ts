import { describe, expect, it } from 'vitest';
import { seeded } from '../breach/random';
import type { Rect } from '../city/layout';
import { LAYER } from '../world/layers';
import type { Vec3 } from '../math';
import {
	enters,
	grown,
	inside,
	OPEN_GROUND,
	openGround,
	openGroundOf,
	planShape,
	rectShape,
	type OpenGround,
	type Spot
} from './openGround';
import { fromMesa, TUNNEL } from './passage';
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

	it.each([5, 42])('misses nothing that stands anywhere in the town (seed %i, #3407)', (seed) => {
		const { ground } = townOf(seed);
		// Asked of every one of them in turn: what `free` and `straight` ask only of those near.
		const shapes = ground.standing.map((r) => {
			const by = OPEN_GROUND.body + OPEN_GROUND.clear;
			return r.plan ? planShape(r.plan, by) : rectShape(grown(r, by));
		});
		const random = seeded(seed);
		const spot = () => ({ x: random() * 640 - 320, z: random() * 480 - 240 });
		let held = 0;
		let blocked = 0;
		for (let k = 0; k < 3000; k++) {
			const [a, b] = [spot(), spot()];
			const taken = shapes.some((s) => inside(s, a));
			const shut = shapes.some((s) => enters(s, a, b) !== null);
			expect(apart(ground.free(a), a) > 0, `stands at ${a.x}, ${a.z}`).toBe(taken);
			expect(ground.straight(a, b), `${a.x}, ${a.z} to ${b.x}, ${b.z}`).toBe(!shut);
			if (taken) held++;
			if (shut) blocked++;
		}
		expect(held).toBeGreaterThan(100);
		expect(blocked).toBeGreaterThan(100);
		expect(blocked).toBeLessThan(3000);
	});

	it('goes round houses and trunks, and climbs over the cars', () => {
		const { sim, ground } = townOf(5);
		const buildings = new Set(
			ground.standing.flatMap((s) => (s.building === undefined ? [] : [s.building]))
		);
		expect(buildings.size).toBe(sim.layout.buildings.length);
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

	it('is made again as a garage door opens and as it shuts, and kept in between (#3435)', () => {
		const { world, layout } = townOf(5).sim;
		const door = world.boxes.find((e) => e.garage !== undefined)!.box as { center: Vec3 };
		const shut = door.center;
		const before = openGroundOf(layout, world);
		expect(openGroundOf(layout, world)).toBe(before);
		try {
			door.center = { ...shut, y: -10 };
			const open = openGroundOf(layout, world);
			expect(open).not.toBe(before);
			expect(openGroundOf(layout, world)).toBe(open);
			door.center = shut;
			expect(openGroundOf(layout, world)).not.toBe(open);
		} finally {
			door.center = shut;
		}
	});

	it('goes close round the mesa’s own outline, cut corners and all, and never into its tunnel (#3120)', () => {
		const { ground } = townOf(5);
		const whole = ground.standing.filter((s) => s.plan && s.x1 - s.x0 > 100);
		expect(whole, 'the town’s mesa, once').toHaveLength(1);
		const plan = whole[0]!.plan!;
		/** How far out of the outline `p` is: its furthest past any side. */
		const outOf = (p: Spot) =>
			Math.max(
				...plan.map((a, i) => {
					const b = plan[(i + 1) % plan.length]!;
					return ((p.x - a.x) * (b.z - a.z) - (p.z - a.z) * (b.x - a.x)) / apart(a, b);
				})
			);
		// Beyond each corner, as near as its body goes, all the way round.
		const middle = { x: (whole[0]!.x0 + whole[0]!.x1) / 2, z: (whole[0]!.z0 + whole[0]!.z1) / 2 };
		const round = plan.map((c) => {
			const k = 1 + 14 / apart(c, middle);
			return { x: middle.x + (c.x - middle.x) * k, z: middle.z + (c.z - middle.z) * k };
		});
		round.forEach((a, i) => {
			expect(apart(ground.free(a), a), `corner ${i} is open`).toBe(0);
			const way = ground.way(a, round[(i + 4) % round.length]!);
			expect(apart(way.at(-1)!, round[(i + 4) % round.length]!)).toBeLessThan(0.01);
			way.forEach((p, k) => {
				const from = k ? way[k - 1]! : a;
				for (let t = 0; t <= 1; t += 0.02) {
					const q = { x: from.x + (p.x - from.x) * t, z: from.z + (p.z - from.z) * t };
					expect(outOf(q)).toBeGreaterThan(OPEN_GROUND.body - 0.01);
				}
			});
		});
		for (const own of TUNNEL.line.slice(1)) {
			const p = fromMesa('town', own.x - 0.5, own.z);
			expect(outOf(ground.free(p)), 'put out of the tunnel').toBeGreaterThan(OPEN_GROUND.body);
		}
	});
});
