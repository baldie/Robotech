import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { AssetContainer } from '@babylonjs/core/assetContainer';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cityProxies } from '../../core/city/biome';
import type { CityLayout } from '../../core/city/layout';
import { macrossCity } from '../../core/city/levels';
import { officePlanned } from '../../core/city/office';
import { planShopFitWithin } from '../../core/city/shopFit';
import { ALL_INTERIORS } from '../../core/city/stream';
import { townLayout } from '../../core/earth/town';
import { furnitureBoxes } from '../../core/onfoot/furniture';
import { createFootWorld } from '../../core/onfoot/world';
import { createAllInsides } from './allInsides';
import { CITY_LOOK } from './looks';

vi.mock('@babylonjs/core/Loading/sceneLoader', async (original) => ({
	...(await original<object>()),
	LoadAssetContainerAsync: async (_url: string, scene: Scene) => new AssetContainer(scene)
}));

const BUDGET_MS = 2;
const FRAMES = 6000;

describe('the houses round a rider on Earth (#3800)', () => {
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

	/** The insides round (0, 0), nobody on foot, after `FRAMES` frames of a clock that never reads the wall (#817). */
	function ridden(layout: CityLayout) {
		const tuning = ALL_INTERIORS.lowPower;
		const world = createFootWorld(layout, cityProxies(layout), { offices: true, stream: tuning });
		const city = { meshes: [], stats: { triangles: 0, meshes: 0 } };
		let t = 0;
		const all = createAllInsides(scene, world, city, CITY_LOOK, tuning, {
			offices: true,
			lowPower: true,
			now: () => (t += 0.5)
		});
		for (let i = 0; i < FRAMES; i++) all.frame(0, 0, 0, BUDGET_MS);
		const { interiors } = world;
		const held = interiors.held().map((id) => ({
			inside: interiors.peek(id)!,
			far: interiors.lotDistance(id, 0, 0)
		}));
		all.dispose();
		return held;
	}

	it('have their furniture planned before a missile looks in, shop fixtures and all', () => {
		const held = ridden(townLayout(5));
		expect(held.filter((h) => h.far > 30).length).toBeGreaterThan(0);
		expect(held.filter((h) => !officePlanned(h.inside, 0)).map((h) => h.inside.id)).toEqual([]);
		for (const { inside } of held) expect(planShopFitWithin(inside, 0, -Infinity)).toBe(true);
	});

	it('have the furniture they would have had, planned all at once', () => {
		const town = townLayout(5);
		const fresh = createFootWorld(town, cityProxies(town), { offices: true });
		for (const { inside } of ridden(town))
			expect(furnitureBoxes(inside, 0)).toEqual(furnitureBoxes(fresh.interior(inside.id), 0));
	});

	it('leave Macross City as it was: nothing planned for a pilot in the machine', () => {
		const held = ridden(macrossCity(5, { avenue: false, hull: false }));
		expect(held.length).toBeGreaterThan(0);
		expect(held.some((h) => officePlanned(h.inside, 0))).toBe(false);
	});
});
