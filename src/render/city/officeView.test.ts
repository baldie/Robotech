import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Scene } from '@babylonjs/core/scene';
import { AssetContainer } from '@babylonjs/core/assetContainer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInteriors, sealedInterior } from '../../core/city/interior';
import { macrossCity } from '../../core/city/levels';
import { cityLayout } from '../../core/city/simCity';
import { furnishOfficeFloor } from '../../core/city/office';
import { CITY_LOOK } from './looks';
import { floorAt, officeView, visiblePlacements } from './officeView';

const loader = vi.hoisted(() => ({ urls: [] as string[], fail: new Set<string>() }));
vi.mock('@babylonjs/core/Loading/sceneLoader', async (original) => ({
	...(await original<object>()),
	LoadAssetContainerAsync: async (url: string, scene: Scene) => {
		loader.urls.push(url);
		if ([...loader.fail].some((f) => url.includes(f))) throw new Error(`404 ${url}`);
		return new AssetContainer(scene);
	}
}));

const city = macrossCity(5);
const inside = createInteriors(city).interiorFor(361);

describe('which office floor is drawn (#317)', () => {
	it('is the floor the eye stands on, switching halfway up the stair', () => {
		const f = inside.floors;
		expect(floorAt(inside, f[0]!.y + 1.65)).toBe(0);
		expect(floorAt(inside, f[2]!.y + 1.65)).toBe(2);
		expect(floorAt(inside, f[3]!.y - 0.4)).toBe(3);
		expect(floorAt(inside, f[3]!.y - 1)).toBe(2);
	});

	it('draws one floor, and of its neighbours only what shows through the stair hole', () => {
		const floors = new Map([1, 2, 3].map((k) => [k, furnishOfficeFloor(inside, k)]));
		const shown = visiblePlacements(inside, 2, (k) => floors.get(k));
		const own = floors.get(2)!;
		expect(shown.slice(0, own.length)).toEqual(own);
		const others = shown.length - own.length;
		expect(others).toBeLessThan((floors.get(1)!.length + floors.get(3)!.length) / 4);
	});
});

describe('officeView without the office kit', () => {
	let engine: NullEngine;
	let scene: Scene;
	beforeEach(() => {
		engine = new NullEngine();
		scene = new Scene(engine);
		new FreeCamera('eye', new Vector3(0, 0, 0), scene);
		loader.urls.length = 0;
		loader.fail.clear();
	});
	afterEach(() => {
		scene.dispose();
		engine.dispose();
	});

	it('furnishes the building as before, with no error, when the kit is missing', async () => {
		loader.fail.add('/office/');
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const view = officeView(scene, inside, CITY_LOOK);
		await expect(view.ready).resolves.toBeUndefined();
		expect(warn).toHaveBeenCalledWith(
			expect.stringContaining('furnished as before'),
			expect.anything()
		);
		// The living-room kit, the fallback, was asked for.
		expect(loader.urls.some((u) => u.includes('/furniture/'))).toBe(true);
		view.dispose();
		warn.mockRestore();
	});

	it('loads the office kit once, when the building’s inside is built', async () => {
		const view = officeView(scene, inside, CITY_LOOK);
		await view.ready;
		expect(loader.urls.filter((u) => u.includes('/office/'))).toHaveLength(1);
		view.dispose();
	});

	it('draws nothing for a sealed building, wrecked, and asks for no floor (#1380)', async () => {
		const laid = cityLayout('', 5);
		const id = laid.buildings.findIndex((b) => b.prefab);
		const sealed = sealedInterior(laid.buildings[id]!, id);
		const error = vi.spyOn(console, 'error');
		const view = officeView(scene, sealed, CITY_LOOK, () => true);
		await view.ready;
		expect(() => {
			for (let i = 0; i < 3; i++) scene.render();
		}).not.toThrow();
		expect(error).not.toHaveBeenCalled();
		expect(view.stats().triangles).toBe(0);
		view.dispose();
		error.mockRestore();
	});
});
