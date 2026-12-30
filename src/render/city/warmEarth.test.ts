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
import { shopFitPlanned } from '../../core/city/shopFit';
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
const FRAMES = 26000;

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

	/** The insides round (x, z), nobody on foot, the feet at `y`, after `FRAMES` frames of a clock that never reads the wall (#817). */
	function ridden(layout: CityLayout, { x, y, z } = { x: 0, y: 0, z: 0 }) {
		const tuning = ALL_INTERIORS.lowPower;
		const world = createFootWorld(layout, cityProxies(layout), { offices: true, stream: tuning });
		const city = { meshes: [], stats: { triangles: 0, meshes: 0 } };
		let t = 0;
		const all = createAllInsides(scene, world, city, CITY_LOOK, tuning, {
			offices: true,
			lowPower: true,
			now: () => (t += 0.5)
		});
		for (let i = 0; i < FRAMES; i++) all.frame(x, y, z, BUDGET_MS);
		const { interiors } = world;
		const held = interiors.held().map((id) => ({
			inside: interiors.peek(id)!,
			far: interiors.lotDistance(id, x, z)
		}));
		all.dispose();
		return held;
	}

	/** The rider in the street beside the town's shop. */
	function besideShop(layout: CityLayout, y = 0) {
		const shop = layout.buildings.findIndex((b) => b.parts[0]!.shops);
		const { lot } = layout.buildings[shop]!;
		return { shop, at: { x: lot.x1 + 5, y, z: (lot.z0 + lot.z1) / 2 } };
	}

	it('have their furniture planned before a missile looks in', () => {
		const held = ridden(townLayout(5));
		expect(held.filter((h) => h.far > 30).length).toBeGreaterThan(0);
		expect(held.filter((h) => !officePlanned(h.inside, 0)).map((h) => h.inside.id)).toEqual([]);
	});

	it("have the shop's fixtures planned too (#3810)", () => {
		const town = townLayout(5);
		const { shop, at } = besideShop(town);
		const held = ridden(town, at);
		expect(held.map((h) => h.inside.id)).toContain(shop);
		expect(held.filter((h) => !shopFitPlanned(h.inside, 0)).map((h) => h.inside.id)).toEqual([]);
	});

	it('have every floor planned, however high the armour is (#3810)', () => {
		const town = townLayout(5);
		const { at } = besideShop(town, 8);
		const held = ridden(town, at);
		expect(held.length).toBeGreaterThan(0);
		const left = held.flatMap(({ inside }) =>
			inside.floors
				.map((_, k) => k)
				.filter((k) => !officePlanned(inside, k) || !shopFitPlanned(inside, k))
				.map((k) => `${inside.id}:${k}`)
		);
		expect(left).toEqual([]);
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
