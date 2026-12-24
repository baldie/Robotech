import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { celCraft, craftLight, isCraftCel, pickCraftCel, setCraftCel } from './craftCel';
import { createLighting } from './lighting';
import { LIGHTINGS } from './lighting/looks';

// NullEngine has no GPU cube texture.
vi.mock('./cube', () => ({ bakeCube: () => null }));
vi.mock('./environment', () => ({ neutralEnvironment: () => null }));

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

function part(name: string, material: PBRMaterial): Mesh {
	const mesh = new Mesh(name, scene);
	mesh.material = material;
	return mesh;
}

/** This frame's light, which must be there. */
function lightNow() {
	const light = craftLight(scene);
	expect(light, 'the light the bands read').not.toBeNull();
	return light!;
}

describe("the Veritech's cel bands (#2839)", () => {
	it('dresses each opaque paint once, its colour untouched', () => {
		const paint = new PBRMaterial('Red', scene);
		paint.albedoColor = new Color3(0.8, 0.01, 0.01);
		const parts = [part('wing', paint), part('tail', paint)];
		celCraft(parts);
		celCraft(parts);
		expect(isCraftCel(paint)).toBe(true);
		expect(paint.pluginManager!._plugins.filter((p) => p.name === 'CraftCel')).toHaveLength(1);
		expect(paint.albedoColor.equals(new Color3(0.8, 0.01, 0.01))).toBe(true);
	});

	it('leaves the canopy glass as it was', () => {
		const hull = new PBRMaterial('Red', scene);
		const glass = new PBRMaterial('Window', scene);
		glass.alpha = 0.25;
		celCraft([part('wing', hull), part('canopy', glass)]);
		expect([isCraftCel(hull), isCraftCel(glass)]).toEqual([true, false]);
	});

	it('?craftcel=off leaves every paint smooth', () => {
		expect(pickCraftCel('')).toBe(true);
		expect(pickCraftCel('?craftcel=off')).toBe(false);
		const worn = [true, false].map((on) => {
			setCraftCel(scene, on);
			const paint = new PBRMaterial('Red', scene);
			celCraft([part('wing', paint)]);
			return isCraftCel(paint);
		});
		expect(worn).toEqual([true, false]);
	});

	it('takes its light from the scene, a lamp that names its meshes included', () => {
		createLighting(scene, LIGHTINGS.a);
		const space = lightNow();
		const sun = scene.getLightByName('sun')!;
		expect(space.key.x).toBeCloseTo(sun.intensity, 5);
		// The city's daylight names what stood there when it was built: a craft made later counts too.
		const lamp = new HemisphericLight('City daylight', new Vector3(0, 1, 0), scene);
		lamp.includedOnlyMeshes = [new Mesh('street', scene)];
		scene.incrementRenderId();
		expect(lightNow().ambient.x).toBeGreaterThan(space.ambient.x);
		lamp.setEnabled(false);
		scene.incrementRenderId();
		expect(lightNow().ambient.x).toBeCloseTo(space.ambient.x, 5);
	});

	it('follows the lights as a roof dims them', () => {
		createLighting(scene, LIGHTINGS.a);
		const before = lightNow().key.x;
		for (const light of scene.lights) light.intensity *= 0.45;
		scene.incrementRenderId();
		expect(lightNow().key.x).toBeCloseTo(before * 0.45, 5);
	});

	it('has no bands without a sun to band (?light=off)', () => {
		createLighting(scene, LIGHTINGS.off);
		expect(craftLight(scene)).toBeNull();
		createLighting(scene, LIGHTINGS.a);
		scene.incrementRenderId();
		expect(craftLight(scene)).not.toBeNull();
	});
});
