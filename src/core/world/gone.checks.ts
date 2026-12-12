/**
 * The checks behind gone.test and gone.sweep.test (#1044): a River City car
 * blown to rubble leaves nothing solid. Once its placement is in
 * `World.gone`, no ray of any use meets its box, no contact finds it near,
 * and the pilot on foot walks through where it stood. The test runs them on
 * a seeded sample of cars; the sweep on every car of the city.
 */
import { expect } from 'vitest';
import { standingPosts } from '../city/biome';
import { breakKindOf } from '../city/breakables';
import type { CityLayout } from '../city/layout';
import type { FootWorld } from '../onfoot/world';
import { carsOf, cityWorld } from './city';
import { boxesNear, MASKS, occluders, ray, stops, USES } from './occlusion';
import { LAYER } from './layers';
import type { WorldBox } from './world';

/** Every layer bit, so `boxesNear` asks for everything. */
const ALL = 0xffffff;

/** Blows each car of `cars` (from `layout`'s world) in turn and checks nothing of it is left. */
export function checkGone(layout: CityLayout, pick: (cars: WorldBox[]) => WorldBox[]): number {
	const world = cityWorld(layout);
	const o = occluders(world);
	const all = world.boxes.filter(
		(e) => e.layers & LAYER.CAR && e.placement?.item.startsWith('rivercars/')
	);
	expect(all.length).toBeGreaterThan(0);
	const posts = carsOf(world);
	const cars = pick(all);
	for (const car of cars) {
		const { center: c, half: h } = car.box;
		// Across the car at mid height, along both of its plan axes.
		const lines = [
			[
				{ x: c.x - h.x - 1, y: c.y, z: c.z },
				{ x: c.x + h.x + 1, y: c.y, z: c.z }
			],
			[
				{ x: c.x, y: c.y, z: c.z - h.z - 1 },
				{ x: c.x, y: c.y, z: c.z + h.z + 1 }
			]
		] as const;
		const meets = () =>
			USES.filter((use) =>
				lines.some(([a, b]) => {
					// Only the car may stop it: skip everything else on the line.
					const hit = ray(o, a, b, use, { skip: (e) => e !== car });
					return hit?.entry === car;
				})
			);
		const near = () => boxesNear(o, c.x, c.z, 1, ALL).includes(car);
		const foot: FootWorld = { near: () => [car.box] } as unknown as FootWorld;
		const stands = () =>
			standingPosts(foot, posts, (p) =>
				breakKindOf(p.item) === 'car' ? world.gone!.has(p) : false
			)
				.near(c.x, c.z, 3, 0, 2)
				.includes(car.box);

		// Standing: what its mask stops on meets it; contact and the pilot find it.
		const stoppers = USES.filter((use) => stops(MASKS[use], car.layers));
		expect(meets(), car.placement!.item).toEqual(stoppers);
		expect(near()).toBe(true);
		expect(stands()).toBe(true);

		world.gone!.add(car.placement!);
		expect(meets(), car.placement!.item).toEqual([]);
		expect(near()).toBe(false);
		expect(stands()).toBe(false);
		world.gone!.clear();
	}
	return cars.length;
}
