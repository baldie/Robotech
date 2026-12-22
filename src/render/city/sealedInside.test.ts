import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Scene } from '@babylonjs/core/scene';
import { AssetContainer } from '@babylonjs/core/assetContainer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cityProxies } from '../../core/city/biome';
import { cityLayout } from '../../core/city/simCity';
import { NO_STREAM } from '../../core/city/stream';
import { createPilot, PILOT } from '../../core/onfoot/pilot';
import { createFootWorld } from '../../core/onfoot/world';
import { createFootStage } from './footStage';
import type { CityView } from './index';
import { CITY_LOOK } from './looks';

vi.mock('@babylonjs/core/Loading/sceneLoader', async (original) => ({
	...(await original<object>()),
	LoadAssetContainerAsync: async (_url: string, scene: Scene) => new AssetContainer(scene)
}));

const layout = cityLayout('?prefabdoors=sealed', 5);
const proxies = cityProxies(layout);

describe('on foot on a sealed building (#1380)', () => {
	let engine: NullEngine;
	let scene: Scene;
	beforeEach(() => {
		engine = new NullEngine();
		scene = new Scene(engine);
		new FreeCamera('eye', new Vector3(0, 2, 0), scene);
	});
	afterEach(() => {
		scene.dispose();
		engine.dispose();
	});

	it('standing on a prefab’s roof, offices and wrecks on, draws frames without throwing', async () => {
		const id = layout.buildings.findIndex((b) => b.prefab);
		expect(id).toBeGreaterThanOrEqual(0);
		const b = layout.buildings[id]!;
		const top = b.parts.at(-1)!;
		const world = createFootWorld(layout, proxies, { stream: NO_STREAM });
		const city: CityView = { meshes: [], stats: { triangles: 0, meshes: 0 }, doors: () => {} };
		const stage = createFootStage(scene, world, city, CITY_LOOK, PILOT, null, {
			offices: true,
			wrecks: true,
			stream: false
		});
		const error = vi.spyOn(console, 'error');
		const pilot = createPilot({ x: (top.x0 + top.x1) / 2, y: top.y1, z: (top.z0 + top.z1) / 2 }, 0);
		for (let i = 0; i < 5; i++) stage.frame(pilot, 16);
		await new Promise((r) => setTimeout(r, 0));
		scene.activeCamera!.position.set((top.x0 + top.x1) / 2, top.y1 + 1.6, (top.z0 + top.z1) / 2);
		expect(() => {
			for (let i = 0; i < 5; i++) scene.render();
		}).not.toThrow();
		// Fixed at the source, not caught by the guard (frameGuard): nothing logged, no inside built for it.
		expect(error).not.toHaveBeenCalled();
		expect(stage.building).toBe(id);
		expect(scene.meshes.some((m) => m.name.startsWith(`Interior ${id}`))).toBe(false);
		error.mockRestore();
		stage.dispose();
	});
});
