import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BACKDROP_GROUP } from '../groups';
import { HULLS } from './fleet';
import { buildFleet, FleetPlugin, LOD_NAMES, prepareTemplates } from './hulls';
import { HULL_FAR, HULL_NEAR } from './index';
import { generateBattle, LOOKS } from './plan';

const importer = vi.hoisted(() => ({
	result: null as null | (() => Promise<{ meshes: Mesh[] }>)
}));
vi.mock('@babylonjs/core/Loading/sceneLoader', async (original) => ({
	...(await original<object>()),
	ImportMeshAsync: async (url: string, scene: Scene) =>
		importer.result ? importer.result() : { meshes: [new Mesh(url, scene)] }
}));

let engine: NullEngine;
let scene: Scene;
beforeEach(() => {
	engine = new NullEngine();
	scene = new Scene(engine);
	new FreeCamera('eye', Vector3.Zero(), scene);
});
afterEach(() => {
	importer.result = null;
	scene.dispose();
	engine.dispose();
});

/** Stands in for the loaded glTF: a root with both levels of detail under it. */
function fakeFlagship(): Mesh[] {
	const root = new Mesh('__root__', scene);
	const material = new PBRMaterial('flagship hull', scene);
	material.bumpTexture = new Texture(null, scene);
	const lods = LOD_NAMES.map((name) => {
		const box = CreateBox(name, { width: 4024, height: 700, depth: 570 }, scene);
		box.parent = root;
		box.material = material;
		return box;
	});
	return [root, ...lods];
}

const options = {
	look: HULLS.a,
	lowPower: false,
	near: HULL_NEAR,
	far: HULL_FAR,
	hazeColor: [0.06, 0.09, 0.13] as [number, number, number],
	hazeMax: 0.4
};

describe('prepareTemplates', () => {
	it('keeps both levels of detail, hidden in the backdrop group, and drops the rest', () => {
		const meshes = fakeFlagship();
		const templates = prepareTemplates(meshes)!;
		expect(templates.map((m) => m.name)).toEqual(LOD_NAMES.map((n) => `battle ${n}`));
		for (const t of templates) {
			expect(t.parent).toBeNull();
			expect(t.isEnabled()).toBe(false);
			expect(t.renderingGroupId).toBe(BACKDROP_GROUP);
		}
		expect(meshes[0]!.isDisposed()).toBe(true);
	});

	it('gives up on a file without them, disposing what it loaded', () => {
		const stray = new Mesh('/assets/flagship/slice/scene.gltf', scene);
		expect(prepareTemplates([stray])).toBeNull();
		expect(stray.isDisposed()).toBe(true);
	});
});

describe('buildFleet', () => {
	it('places one lit hull per planned ship, heroes at full detail, each with its depth slice', () => {
		const plan = generateBattle(LOOKS.d);
		const [full, light] = prepareTemplates(fakeFlagship())!;
		const ships = buildFleet(plan, [full, light], options);
		expect(ships).toHaveLength(plan.ships.length);
		for (const [i, ship] of ships.entries()) {
			expect(ship.name).toMatch(/^battle hull/);
			expect(ship.infiniteDistance).toBe(true);
			expect(ship.renderingGroupId).toBe(BACKDROP_GROUP);
			expect(ship.isPickable).toBe(false);
			expect(ship.isEnabled()).toBe(true);
			expect(ship.geometry).toBe((plan.ships[i]!.hero ? full : light).geometry);
			const plugin = ship.material!.pluginManager!.getPlugin<FleetPlugin>('FleetSlice')!;
			const [, , near, far] = plugin.slice;
			expect(near).toBeGreaterThanOrEqual(HULL_NEAR - 1e-6);
			expect(far).toBeLessThanOrEqual(HULL_FAR + 1e-6);
			expect(plugin.haze[3]).toBeCloseTo(plan.ships[i]!.haze * 0.4);
		}
		expect(() => scene.render()).not.toThrow();
	});

	it('draws only the light model and drops the normal map on a low-power device', () => {
		const plan = generateBattle(LOOKS.c);
		const [full, light] = prepareTemplates(fakeFlagship())!;
		const ships = buildFleet(plan, [full, light], { ...options, lowPower: true });
		for (const ship of ships) expect(ship.geometry).toBe(light.geometry);
		expect((full.material as PBRMaterial).bumpTexture).toBeNull();
	});

	it('takes the paint candidate as a tint', () => {
		const plan = generateBattle(LOOKS.a);
		const ships = buildFleet(plan, prepareTemplates(fakeFlagship())!, {
			...options,
			look: HULLS.b
		});
		const albedo = (ships[0]!.material as PBRMaterial).albedoColor;
		expect([albedo.r, albedo.g, albedo.b]).toEqual([...HULLS.b.tint]);
	});
});

describe('loadBattle', () => {
	it('keeps the flat silhouettes when the model has no hulls in it', async () => {
		const { loadBattle } = await import('./index');
		const meshes = await loadBattle(scene, LOOKS.c, { hulls: HULLS.a });
		expect(meshes.some((m) => m.name === 'battle ships')).toBe(true);
		expect(meshes.some((m) => m.name.startsWith('battle hull'))).toBe(false);
	});

	it('keeps the flat silhouettes when the model fails to load', async () => {
		importer.result = () => Promise.reject(new Error('offline'));
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const { loadBattle } = await import('./index');
		const meshes = await loadBattle(scene, LOOKS.c, { hulls: HULLS.a });
		expect(meshes.some((m) => m.name === 'battle ships')).toBe(true);
		expect(warn).toHaveBeenCalled();
		warn.mockRestore();
	});

	it('builds the 3D hulls from the model, and no flat ones', async () => {
		importer.result = async () => ({ meshes: fakeFlagship() });
		const { loadBattle } = await import('./index');
		const plan = generateBattle(LOOKS.c);
		const meshes = await loadBattle(scene, LOOKS.c, { hulls: HULLS.a });
		expect(meshes.filter((m) => m.name.startsWith('battle hull'))).toHaveLength(plan.ships.length);
		expect(meshes.some((m) => m.name === 'battle ships')).toBe(false);
		expect(scene.meshes.some((m) => m.name === '__root__')).toBe(false);
	});

	it('builds flat hulls without loading anything for ?hulls=flat', async () => {
		importer.result = () => Promise.reject(new Error('should not load'));
		const { loadBattle } = await import('./index');
		const meshes = await loadBattle(scene, LOOKS.c, { hulls: HULLS.flat });
		expect(meshes.some((m) => m.name === 'battle ships')).toBe(true);
	});
});
