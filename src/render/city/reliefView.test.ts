import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GATHER_SLACK, reachOf } from '../../core/city/budget';
import type { ItemRef } from '../../core/city/kits';
import { cityLayout } from '../../core/city/layout';
import { RELIEF } from '../../core/city/relief';
import { TORN, type ReliefRuinState } from '../../core/city/reliefRuin';
import { TOWER_RELIEF } from '../../core/city/towerRelief';
import { InstanceSet } from './kitView';
import { CITY_LOOK } from './looks';
import { createReliefView } from './reliefView';

const layout = cityLayout(5);

function makeScene() {
	const engine = new NullEngine();
	const scene = new Scene(engine);
	const camera = new FreeCamera('cam', new Vector3(0, 12, 0), scene);
	scene.activeCamera = camera;
	return { engine, scene, camera };
}

function tickBeforeRender(scene: Scene, camera: FreeCamera, pos: Vector3) {
	camera.position.copyFrom(pos);
	camera.computeWorldMatrix();
	scene.onBeforeRenderObservable.notifyObservers(scene);
}

describe('createReliefView moving-only updates (#2208)', () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('updates only moving building item kinds without calling replace each frame', async () => {
		const { engine, scene, camera } = makeScene();
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const info = vi.spyOn(console, 'info').mockImplementation(() => {});
		const replaceSpy = vi.spyOn(InstanceSet.prototype, 'replace');
		const updateSpy = vi.spyOn(InstanceSet.prototype, 'updateFixed');

		const view = createReliefView(scene, layout, CITY_LOOK, { lowPower: false, damage: true });
		await view.ready;

		// Pick a low-rise building that has head/sill pieces (and no tower pieces).
		const all = view.pieces();
		const byBuilding = new Map<number, Set<ItemRef>>();
		for (const p of all) {
			let s = byBuilding.get(p.building);
			if (!s) byBuilding.set(p.building, (s = new Set()));
			s.add(p.placement.item);
		}
		const targetPiece = all.find(
			(p) =>
				p.kind === 'head' &&
				!byBuilding.get(p.building)!.has(TOWER_RELIEF.crown) &&
				!byBuilding.get(p.building)!.has(TOWER_RELIEF.fin)
		)!;
		expect(targetPiece).toBeDefined();
		const buildingId = targetPiece.building;

		// Place camera right next to the target building and run initial gather.
		tickBeforeRender(
			scene,
			camera,
			new Vector3(targetPiece.placement.x, 12, targetPiece.placement.z)
		);
		expect(replaceSpy).toHaveBeenCalled();

		// Start rumbling the building.
		view.rumble(buildingId);
		replaceSpy.mockClear();
		updateSpy.mockClear();

		const state: ReliefRuinState = {
			stage: 'rumbling',
			rumbleT: 0.5,
			sinkT: null,
			tall: 18,
			seed: 123
		};
		view.frame((id) => (id === buildingId ? state : null));

		// Must NOT rebuild nearby placements via replace().
		expect(replaceSpy).toHaveBeenCalledTimes(0);
		// Must call updateFixed with an `only` set scoped to the moving building's item kinds.
		expect(updateSpy).toHaveBeenCalledTimes(1);
		const only = updateSpy.mock.calls[0]![1];
		expect(only).toBeDefined();
		expect(only!.has(RELIEF.head)).toBe(true);
		expect(only!.has(TOWER_RELIEF.crown)).toBe(false);
		expect(only!.has(TOWER_RELIEF.fin)).toBe(false);

		view.dispose();
		scene.dispose();
		engine.dispose();
		warn.mockRestore();
		info.mockRestore();
	});

	it('skips updateFixed entirely when moving buildings are outside gather reach', async () => {
		const { engine, scene, camera } = makeScene();
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const info = vi.spyOn(console, 'info').mockImplementation(() => {});
		const replaceSpy = vi.spyOn(InstanceSet.prototype, 'replace');
		const updateSpy = vi.spyOn(InstanceSet.prototype, 'updateFixed');

		const view = createReliefView(scene, layout, CITY_LOOK, { lowPower: false, damage: true });
		await view.ready;

		const all = view.pieces();
		const lowRise = all.find((p) => p.kind === 'head')!;
		expect(lowRise).toBeDefined();

		// Put camera far away from `lowRise` (well beyond farthest + GATHER_SLACK).
		const farDist =
			Math.max(
				reachOf(RELIEF.head, false),
				reachOf(RELIEF.balcony, false),
				reachOf(TOWER_RELIEF.fin, false)
			) +
			GATHER_SLACK +
			300;
		tickBeforeRender(
			scene,
			camera,
			new Vector3(lowRise.placement.x + farDist, 12, lowRise.placement.z + farDist)
		);

		view.rumble(lowRise.building);
		replaceSpy.mockClear();
		updateSpy.mockClear();

		view.frame((id) =>
			id === lowRise.building
				? { stage: 'rumbling', rumbleT: 1.0, sinkT: null, tall: 18, seed: 7 }
				: null
		);

		expect(replaceSpy).toHaveBeenCalledTimes(0);
		expect(updateSpy).toHaveBeenCalledTimes(0);

		view.dispose();
		scene.dispose();
		engine.dispose();
		warn.mockRestore();
		info.mockRestore();
	});

	it('includes TORN in only when a moving building has a torn shopfront, and still replaces on membership changes', async () => {
		const { engine, scene, camera } = makeScene();
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const info = vi.spyOn(console, 'info').mockImplementation(() => {});
		const replaceSpy = vi.spyOn(InstanceSet.prototype, 'replace');
		const updateSpy = vi.spyOn(InstanceSet.prototype, 'updateFixed');

		const view = createReliefView(scene, layout, CITY_LOOK, { lowPower: false, damage: true });
		await view.ready;

		const shop = view.pieces().find((p) => p.kind === 'shop')!;
		expect(shop).toBeDefined();

		tickBeforeRender(scene, camera, new Vector3(shop.placement.x, 12, shop.placement.z));

		// Membership change: tore() must call replace() and full updateFixed().
		replaceSpy.mockClear();
		updateSpy.mockClear();
		view.tore([
			view
				.pieces()
				.filter((p) => p.kind === 'shop')
				.indexOf(shop)
		]);
		expect(replaceSpy).toHaveBeenCalledTimes(1);
		expect(updateSpy).toHaveBeenCalledTimes(1);
		expect(updateSpy.mock.calls[0]![1]).toBeUndefined();

		// Now rumble/sink that building: frame() must include TORN in `only` without replace().
		view.fell(shop.building);
		replaceSpy.mockClear();
		updateSpy.mockClear();
		view.frame((id) =>
			id === shop.building
				? { stage: 'fallen', rumbleT: null, sinkT: 0.5, tall: 18, seed: 9 }
				: null
		);
		expect(replaceSpy).toHaveBeenCalledTimes(0);
		expect(updateSpy).toHaveBeenCalledTimes(1);
		const only = updateSpy.mock.calls[0]![1];
		expect(only).toBeDefined();
		expect(only!.has(TORN)).toBe(true);

		// Membership change: settle() must call replace() and full updateFixed().
		replaceSpy.mockClear();
		updateSpy.mockClear();
		view.settle(shop.building, 200);
		expect(replaceSpy).toHaveBeenCalledTimes(1);
		expect(updateSpy).toHaveBeenCalledTimes(1);
		expect(updateSpy.mock.calls[0]![1]).toBeUndefined();

		// Membership change: reset() must call replace() and full updateFixed().
		replaceSpy.mockClear();
		updateSpy.mockClear();
		view.reset();
		expect(replaceSpy).toHaveBeenCalledTimes(1);
		expect(updateSpy).toHaveBeenCalledTimes(1);
		expect(updateSpy.mock.calls[0]![1]).toBeUndefined();

		view.dispose();
		scene.dispose();
		engine.dispose();
		warn.mockRestore();
		info.mockRestore();
	});
});
