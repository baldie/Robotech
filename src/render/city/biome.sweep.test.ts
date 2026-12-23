// The rest of what `loadCityBiome` makes (#472, #2713): the inside asked for, the glass, the
// breakables and the car fires, each a city or three loaded. biome.test.ts keeps a sample.
import { describe, expect, it, vi } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { defaultGrazeTuning } from '../../core/collision/graze';
import { breakKindOf } from '../../core/city/breakables';
import { carsOnFire } from '../../core/city/street';
import { loadCityBiome } from './biome';
import { layoutUntouched } from './biome.checks';

// Every test loads city 3, and the layout takes a second or more to make: make it
// once (#472). The last test holds that nothing a load does changes the shared one.
vi.mock('../../core/city/levels', async (importOriginal) =>
	(await import('./biome.checks')).madeOnce(
		await importOriginal<typeof import('../../core/city/levels')>()
	)
);

describe('loadCityBiome', () => {
	it('builds one building inside, and only that one, for ?interior=, once its code has loaded', async () => {
		const scene = new Scene(new NullEngine());
		const before = scene.meshes.length;
		// The facade relief (#1052) and the rooftop plant (#1215) build in their own time, not the
		// interior's: each city's are awaited before its meshes are counted.
		const settled = (c: ReturnType<typeof loadCityBiome>) =>
			Promise.all([c.relief.ready, c.roofPlant.ready]);
		const plain = loadCityBiome(scene, '?cityseed=3', {
			lowPower: true,
			graze: defaultGrazeTuning
		});
		await settled(plain);
		const cityMeshes = scene.meshes.length - before;
		const city = loadCityBiome(scene, '?cityseed=3&interior=4&floor=1', {
			lowPower: true,
			graze: defaultGrazeTuning
		});
		expect(plain.interior).toBeNull();
		// Until its chunk arrives the chase seat carries on.
		expect(city.interior!.view(16)).toBeNull();
		const debug = (await city.interior!.ready)!;
		await settled(city);
		expect(debug.building).toBe(4);
		expect(debug.interiors.built).toBe(1);
		const added = scene.meshes.length - before - 2 * cityMeshes;
		expect(added).toBe(debug.meshes.meshes.length);
		expect(city.interior!.view(16)!.eye.y).toBeGreaterThan(4);
		city.interior!.dispose();
		expect(scene.meshes.length - before).toBe(2 * cityMeshes);
		expect(city.interior!.view(16)).toBeNull();
	});

	it('creates nothing for City breakables with ?breakables=off (#224), and then no mesh of its own', () => {
		const scene = new Scene(new NullEngine());
		const before = scene.meshes.length;
		const plain = loadCityBiome(scene, '?cityseed=3&breakables=off', {
			lowPower: true,
			graze: defaultGrazeTuning
		});
		const plainMeshes = scene.meshes.length - before;
		expect(plain.breakables).toBeNull();
		const city = loadCityBiome(scene, '?cityseed=3&breakables=on', {
			lowPower: true,
			graze: defaultGrazeTuning
		});
		expect(city.breakables).not.toBeNull();
		// A broken prop is a prop's own instance posed again: the car fires' mesh (#479), in
		// the city's list, and the burning trees' (#480), both hidden until something burns;
		// the driven car's tailpipe (#1334), drivable cars being standard (#1385), and the
		// damaged cars' smoke (#1497).
		expect(scene.meshes.length - before - plainMeshes).toBe(plainMeshes + 4);
		const fires = scene.meshes.find((m) => m.name === 'Car fires')!;
		expect(fires.isVisible).toBe(false);
		expect(city.view.meshes.includes(fires as never)).toBe(true);
		// Broken as it loads: only the cars the evacuation left on fire (#2486).
		const alight = carsOnFire(city.sim.evacuation).length;
		expect(city.breakables!.stats()).toEqual({ broken: alight, moving: 0, burning: 0 });
		const smoke = scene.meshes.find((m) => m.name === 'Burning trees')!;
		expect(smoke.isVisible).toBe(false);
		// Core's street breaks (#2425), and the kit draws what it says; the ids are the props' own.
		const { street, breakables } = city;
		const lamp = street!.placements.find((p) => p.item.includes('lamp'))!;
		expect(street!.hit('stomp', lamp)).toBeGreaterThan(0);
		breakables!.step(street!.state, street!.tick(1000), 1000);
		breakables!.frame();
		expect(breakables!.stats().broken).toBeGreaterThan(alight);
		breakables!.reset();
		expect(city.breakables!.stats().broken).toBe(alight);
		// `?treefire=off` (#480, debug): no burning trees' mesh (the car fires' and the
		// tailpipe's and the damaged cars' smoke stay), nothing burns.
		const count = scene.meshes.length;
		const unlit = loadCityBiome(scene, '?cityseed=3&treefire=off', {
			lowPower: true,
			graze: defaultGrazeTuning
		});
		expect(scene.meshes.length - count).toBe(plainMeshes + 3);
		expect(scene.meshes.filter((m) => m.name === 'Burning trees')).toHaveLength(1);
		expect(unlit.breakables!.stats().burning).toBe(0);
	});

	it('builds no car fires with ?carblast=off (#479): the cars never blow', () => {
		const scene = new Scene(new NullEngine());
		const city = loadCityBiome(scene, '?cityseed=3&breakables=on&carblast=off', {
			lowPower: true,
			graze: defaultGrazeTuning
		});
		expect(scene.meshes.some((m) => m.name === 'Car fires')).toBe(false);
		const car = city.street!.placements.find((p) => breakKindOf(p.item) === 'car')!;
		for (let i = 0; i < 40; i++) city.street!.shoot({ ...car, y: 30 }, { ...car, y: -1 });
		const said = city.street!.tick(1000);
		expect(said.rang).toBeUndefined();
		city.breakables!.step(city.street!.state, said, 1000);
		city.breakables!.frame();
		expect(city.breakables!.wrecks).toBe(0);
	});

	it('loads nothing for a building that is not there', async () => {
		const scene = new Scene(new NullEngine());
		const city = loadCityBiome(scene, '?cityseed=3&interior=999999', {
			lowPower: true,
			graze: defaultGrazeTuning
		});
		expect(await city.interior!.ready).toBeNull();
		expect(city.interior!.view(16)).toBeNull();
	});

	it('draws no glass, and makes nothing for it, with ?glass=off (#363)', () => {
		const scene = new Scene(new NullEngine());
		const before = scene.meshes.length;
		const plain = loadCityBiome(scene, '?cityseed=3&glass=off', {
			lowPower: true,
			graze: defaultGrazeTuning
		});
		const plainMeshes = scene.meshes.length - before;
		expect(plain.glass).toBeNull();
		expect(
			scene.meshes.some((m) => m.name.includes('glass') && m.name !== 'City window glass')
		).toBe(false);
		const city = loadCityBiome(scene, '?cityseed=3&glass=on', {
			lowPower: true,
			graze: defaultGrazeTuning
		});
		expect(city.glass).not.toBeNull();
		// Its three pools, and nothing else; the arrival shows and hides them with the city.
		expect(scene.meshes.length - before - plainMeshes).toBe(plainMeshes + 3);
		expect(city.glass!.meshes.every((m) => city.view.meshes.includes(m as never))).toBe(true);
		expect(city.glass!.stats().drawCalls).toBe(0);
	});

	it('changes no layout: the city 3 every test shares is still as made', layoutUntouched);
});
