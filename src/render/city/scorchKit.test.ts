import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cityLayout } from '../../core/city/layout';
import { castSurface, liveScorches, scorchSurfaces, type Jet } from '../../core/exhaust/scorch';
import { cityWorld } from '../../core/world/city';
import { LAYER, SOLID } from '../../core/world/layers';
import { entries, isGone, view } from '../../core/world/world';
import { createScorchKit } from './scorchKit';

let engine: NullEngine;
let scene: Scene;
beforeEach(() => {
	engine = new NullEngine();
	scene = new Scene(engine);
	new FreeCamera('eye', new Vector3(0, 10, -30), scene);
});
afterEach(() => engine.dispose());

/** Soot burned onto a car goes when its box leaves the world (#2924): blown up, driven off, thrown, cleared. */
describe('soot on a parked car (#2924)', () => {
	// The city's own boxes and cars, wired as marks.wire does.
	const world = cityWorld(cityLayout(5));
	const solids = entries(world, SOLID);
	const cars = solids.filter((e) => e.layers & LAYER.CAR && e.placement);
	afterEach(() => world.gone!.clear());

	const kitOf = () =>
		createScorchKit(scene, view(world, SOLID), { lowPower: false }, (i) =>
			isGone(world, solids[i]!)
		);
	const roofOf = (car: (typeof cars)[number]) => car.box.center.y + car.box.half.y;
	/** A Guardian's foot jet, hovering `up` metres over the roof of `car`. */
	const over = (car: (typeof cars)[number], up = 4): Jet => ({
		origin: { x: car.box.center.x, y: roofOf(car) + up, z: car.box.center.z },
		direction: { x: 0, y: -1, z: 0 },
		length: 6,
		heat: 1,
		burst: 0
	});
	/** Cars open to the sky, and two of them far enough apart that neither's mark feeds the other's. */
	const surfaces = scorchSurfaces(view(world, SOLID));
	const open = cars.filter((c) => {
		const jet = over(c);
		return castSurface(surfaces, jet.origin, jet.direction, 10)?.box === c.box;
	});
	const car = open[0]!;
	const other = open.find(
		(c) => Math.hypot(c.box.center.x - car.box.center.x, c.box.center.z - car.box.center.z) > 20
	)!;

	it('goes on the frame the car leaves the world, with no jet playing', () => {
		const kit = kitOf();
		kit.frame([over(car)], 0);
		expect(kit.pool.marks[0]!.y).toBeCloseTo(roofOf(car), 3);
		kit.frame([], 1);
		expect(liveScorches(kit.pool, 1)).toBe(1);
		world.gone!.add(car.placement!);
		kit.frame([], 2);
		expect(liveScorches(kit.pool, 2)).toBe(0);
		expect(kit.view.drawn).toBe(0);
	});

	it('leaves the soot on another car, and lays new soot on the street where it stood', () => {
		const kit = kitOf();
		kit.frame([over(car), over(other)], 0);
		expect(liveScorches(kit.pool, 0)).toBe(2);
		world.gone!.add(car.placement!);
		kit.frame([over(car)], 1);
		const ys = kit.pool.marks.filter((m) => m.live).map((m) => m.y);
		expect(ys).toHaveLength(2);
		expect(ys.some((y) => Math.abs(y - roofOf(other)) < 0.01)).toBe(true);
		const near = kit.pool.marks.filter(
			(m) => m.live && Math.hypot(m.x - car.box.center.x, m.z - car.box.center.z) < 5
		);
		expect(near).toHaveLength(1);
		expect(near[0]!.y).toBeLessThan(roofOf(car) - 0.5);
	});
});
