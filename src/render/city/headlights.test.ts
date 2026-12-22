import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { macrossCity } from '../../core/city/levels';
import { TUNNEL } from '../../core/city/tunnel';
import { createHeadlights, HEADLIGHTS, lightPatch, lightsTunnel, type LitCar } from './headlights';
import { CITY_LOOK } from './looks';

const tunnel = macrossCity(5, { tunnel: true }).tunnel!;
const [west, east] = tunnel.mouths;
const inside = (over: Partial<LitCar> = {}): LitCar => ({
	x: (west.portal + east.portal) / 2,
	y: tunnel.road,
	z: tunnel.z + 5,
	heading: Math.PI / 2,
	hw: 1.04,
	hd: 2.4,
	...over
});

describe("a driven car's headlights in the tunnel (#2461)", () => {
	let engine: NullEngine;
	let scene: Scene;
	beforeEach(() => {
		engine = new NullEngine();
		scene = new Scene(engine);
	});
	afterEach(() => {
		scene.dispose();
		engine.dispose();
	});

	it('lie ahead of the nose, and turn and move with the car', () => {
		for (const heading of [0, 0.7, Math.PI / 2, -2.4]) {
			const car = inside({ heading });
			const mid = lightPatch(car).reduce((a, p) => ({ x: a.x + p.x / 4, z: a.z + p.z / 4 }), {
				x: 0,
				z: 0
			});
			const ahead = car.hd + HEADLIGHTS.reach / 2;
			expect(mid.x).toBeCloseTo(car.x + Math.sin(heading) * ahead, 6);
			expect(mid.z).toBeCloseTo(car.z + Math.cos(heading) * ahead, 6);
			const on = lightPatch({ ...car, x: car.x + 3 });
			lightPatch(car).forEach((p, k) => expect(on[k]!.x - p.x).toBeCloseTo(3, 6));
		}
	});

	it('light the covered road from a car in it, never the street over it', () => {
		expect(lightsTunnel(tunnel, inside())).toBe(true);
		// Low on the ramp, its light already reaching under the roof.
		expect(lightsTunnel(tunnel, inside({ x: west.portal - 10, y: tunnel.road + 2 }))).toBe(true);
		expect(lightsTunnel(tunnel, inside({ y: 0 }))).toBe(false);
		expect(lightsTunnel(tunnel, inside({ x: west.portal - 60, y: -8 }))).toBe(false);
	});

	it('are drawn flat on the road and the walkways, and not at all with no car lit in the tunnel', () => {
		const view = createHeadlights(scene, tunnel, CITY_LOOK);
		expect(view.mesh.isEnabled()).toBe(false);
		view.frame([inside({ y: 0 }), inside(), inside({ x: west.portal + 40 })]);
		expect(view.mesh.isEnabled()).toBe(true);
		const at = view.mesh.getVerticesData('position')!;
		const heights = new Set(
			Array.from({ length: 16 }, (_, v) => +(at[v * 3 + 1]! - tunnel.road).toFixed(2))
		);
		expect([...heights].sort()).toEqual([0.02, +(0.02 + TUNNEL.walkwayRise).toFixed(2)]);
		// Two cars' patches, and nothing past them.
		expect(
			Array.from(at)
				.slice(16 * 3)
				.every((v) => v === 0)
		).toBe(true);
		view.frame([]);
		expect(view.mesh.isEnabled()).toBe(false);
		view.dispose();
	});
});
