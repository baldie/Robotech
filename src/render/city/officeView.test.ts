import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Scene } from '@babylonjs/core/scene';
import { AssetContainer } from '@babylonjs/core/assetContainer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInteriors, sealedInterior } from '../../core/city/interior';
import { macrossCity } from '../../core/city/levels';
import { cityLayout } from '../../core/city/simCity';
import { furnishOfficeFloor, officeKits, officePlanned } from '../../core/city/office';
import { TOWN, townLayout } from '../../core/earth/town';
import { withDepots } from '../../core/depot/depots';
import { footCamera } from '../../core/onfoot/camera';
import { createPilot, lookFrom, PILOT } from '../../core/onfoot/pilot';
import { CITY_LOOK } from './looks';
import { createInteriorSteps } from './interiorView';
import { loadKit } from './kitView';
import { floorAt, officeView, TOWN_KITS, visiblePlacements } from './officeView';

const loader = vi.hoisted(() => ({ urls: [] as string[], fail: new Set<string>() }));
vi.mock('@babylonjs/core/Loading/sceneLoader', async (original) => ({
	...(await original<object>()),
	LoadAssetContainerAsync: async (url: string, scene: Scene) => {
		loader.urls.push(url);
		if ([...loader.fail].some((f) => url.includes(f))) throw new Error(`404 ${url}`);
		return new AssetContainer(scene);
	}
}));

vi.mock('../sealedModel', async (original) => ({
	...(await original<object>()),
	openSealedModel: async () => new Uint8Array()
}));

const floorAsked = vi.hoisted(() => ({ ks: [] as number[] }));
vi.mock('../../core/city/wreck', async (original) => {
	const real = await original<typeof import('../../core/city/wreck')>();
	return {
		...real,
		officeFloor: (...args: Parameters<typeof real.officeFloor>) => {
			floorAsked.ks.push(args[1]);
			return real.officeFloor(...args);
		}
	};
});

const city = macrossCity(5);
const inside = createInteriors(city).interiorFor(361);

describe("the Earth town's furniture (#3095)", () => {
	it('comes from the kits loaded with the town, so no house loads one mid-run', () => {
		const layout = townLayout(5);
		const houses = createInteriors(layout, TOWN.houses);
		const drawn = new Set(layout.buildings.flatMap((_, id) => officeKits(houses.interiorFor(id))));
		expect([...drawn].sort()).toEqual([...TOWN_KITS].sort());
	});
});

describe('which office floor is drawn (#317)', () => {
	it('is the floor the eye stands on, switching halfway up the stair', () => {
		const f = inside.floors;
		expect(floorAt(inside, f[0]!.y + 1.65)).toBe(0);
		expect(floorAt(inside, f[2]!.y + 1.65)).toBe(2);
		expect(floorAt(inside, f[3]!.y - 0.4)).toBe(3);
		expect(floorAt(inside, f[3]!.y - 1)).toBe(2);
	});

	it('follows the head, never the shoulder camera, so a small turn never empties the floor (#1862)', () => {
		// David's office floor: city 5's building 3, floor 1, the pilot by the desks looking down a little.
		const office = createInteriors(withDepots(macrossCity(5)), 4).interiorFor(3);
		const boxes = [...office.floors[1]!.boxes, ...office.floors[2]!.boxes];
		const eyeFloors = new Set<number>();
		const headFloors = new Set<number>();
		for (let deg = 150; deg <= 210; deg += 2) {
			const pilot = {
				...createPilot({ x: -1102, y: office.floors[1]!.y, z: -512 }, 0),
				yaw: (deg * Math.PI) / 180,
				pitch: -0.53
			};
			const view = footCamera(pilot, null, 16, PILOT, boxes);
			eyeFloors.add(floorAt(office, view.eye.y));
			headFloors.add(floorAt(office, lookFrom(pilot, PILOT).head.y));
		}
		// The camera, stopped just under the ceiling, sat on the next floor's line: it flipped.
		expect([...eyeFloors].sort()).toEqual([1, 2]);
		expect([...headFloors]).toEqual([1]);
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

	it("draws the pilot's floor while the camera is up by the ceiling (#1862)", async () => {
		const f = inside.floors;
		scene.activeCamera!.position.set(0, f[1]!.y + 3.6, 0);
		floorAsked.ks.length = 0;
		const stand = vi.fn(() => f[1]!.y + 1.63);
		const view = officeView(scene, inside, CITY_LOOK, undefined, stand);
		await view.ready;
		scene.render();
		expect(floorAsked.ks[0]).toBe(1);
		view.dispose();
	});

	it('plans the floor and its neighbours before a building shows, a slice at a time (#3162)', async () => {
		// Its own copy: no floor of it is planned yet.
		const fresh = createInteriors(city).interiorFor(361);
		await Promise.all(officeKits(fresh).map((id) => loadKit(scene, id)));
		scene.activeCamera!.position.set(0, fresh.floors[1]!.y + 1.65, 0);
		floorAsked.ks.length = 0;
		const steps = createInteriorSteps(scene, fresh, city.buildings[361]!, CITY_LOOK, {
			offices: true
		});
		let slices = 0;
		let planning = 0;
		let step = steps.next();
		for (; !step.done; step = steps.next(), slices++) {
			const had = floorAsked.ks.length;
			// A frame goes by between slices: it plans nothing itself.
			scene.render();
			expect(floorAsked.ks.length).toBe(had);
			if (!officePlanned(fresh, 1)) planning++;
		}
		expect(planning).toBeGreaterThan(3);
		expect([0, 1, 2].map((k) => officePlanned(fresh, k))).toEqual([true, true, true]);
		expect(floorAsked.ks).toEqual([1, 2, 0]);
		// Shown: the first frame finds it all planned.
		scene.render();
		expect(floorAsked.ks).toEqual([1, 2, 0]);
		step.value.dispose();
	});

	it('lets go of the offices with a building given up on half made (#3162)', async () => {
		const fresh = createInteriors(city).interiorFor(361);
		await Promise.all(officeKits(fresh).map((id) => loadKit(scene, id)));
		scene.activeCamera!.position.set(0, fresh.floors[1]!.y + 1.65, 0);
		const watching = scene.onBeforeRenderObservable.observers.length;
		const steps = createInteriorSteps(scene, fresh, city.buildings[361]!, CITY_LOOK, {
			offices: true
		});
		while (!officePlanned(fresh, 1)) expect(steps.next().done).toBe(false);
		expect(scene.onBeforeRenderObservable.observers.length).toBe(watching + 1);
		steps.return(undefined as never);
		// Babylon takes an observer off on the next task.
		await new Promise((r) => setTimeout(r));
		expect(scene.onBeforeRenderObservable.observers.length).toBe(watching);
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
