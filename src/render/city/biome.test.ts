import { describe, expect, it, vi } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { defaultGrazeTuning } from '../../core/collision/graze';
import { cityProxies } from '../../core/city/biome';
import { dressCity } from '../../core/city/dressing';
import { evacuate } from '../../core/city/evacuation';
import { cityLayout } from '../../core/city/simCity';
import { TOWER_IDS } from '../../core/city/kits';
import { macrossCity } from '../../core/city/levels';
import { breakKindOf } from '../../core/city/breakables';
import { carsOnFire } from '../../core/city/street';
import { ALL_STAND } from '../../core/city/ruin';
import { NO_TEARS } from '../../core/city/reliefRuin';
import { buildSpaceRules, cityRulesData, spaceRulesData } from '../../core/net/rules';
import { loadCityBiome } from './biome';

// Every test loads city 3, and the layout takes a second or more to make: make it
// once (#472). The last test holds that nothing a load does changes the shared one.
vi.mock('../../core/city/levels', async (importOriginal) => {
	const real = await importOriginal<typeof import('../../core/city/levels')>();
	const made = new Map<number, ReturnType<typeof real.macrossCity>>();
	return {
		...real,
		macrossCity: (seed: number) => {
			if (!made.has(seed)) made.set(seed, real.macrossCity(seed));
			return made.get(seed)!;
		},
		freshMacrossCity: real.macrossCity
	};
});

describe('loadCityBiome', () => {
	it('hands back the boxes it collides with, for the graze debug overlay', () => {
		const scene = new Scene(new NullEngine());
		const city = loadCityBiome(scene, '?cityseed=3', { lowPower: true, graze: defaultGrazeTuning });
		expect(city.seed).toBe(3);
		// The expected layout is the render path's own, so it cannot catch a city that lost its
		// contents: assert the UN Spacy hangar (#1258), a depot (#446), a landmark tower (#1294) and
		// an enterable prefab (#1381) stand in it, then that the proxies are those of this layout.
		const layout = cityLayout('?cityseed=3', 3);
		expect(layout.spacyHangars?.[0]).toBeTruthy();
		expect(layout.buildings.some((b) => b.depot)).toBe(true);
		const towers: readonly string[] = TOWER_IDS;
		expect(layout.buildings.some((b) => b.prefab && towers.includes(b.prefab.id))).toBe(true);
		expect(layout.buildings.some((b) => b.prefab?.open)).toBe(true);
		// The jam cars of the evacuation (#376) are boxes too.
		const jam = evacuate(layout, { lowPower: true }, dressCity(layout, { lowPower: true })).cars;
		expect(city.proxies).toEqual(cityProxies(layout, jam));
		// No inside is built unless asked for (#217).
		expect(city.interior).toBeNull();
	});

	it('steps the very buildings its foot world stands on, whatever query the rules come with (#2425)', () => {
		const scene = new Scene(new NullEngine());
		// A joined world's city is built with the join's query, its rules with the page's own.
		const city = loadCityBiome(scene, '?cityseed=3&joined=1', {
			lowPower: true,
			graze: defaultGrazeTuning
		});
		const data = cityRulesData('?cityseed=3', { seed: 3, lowPower: true, arrival: false });
		const rules = city.rules(data, null, buildSpaceRules(spaceRulesData('?cityseed=3'), null));
		const id = city.layout.buildings.findIndex((b) => !b.depot);
		const fell = { hp: 0, level: 4, rumbleAt: 0, fallAt: 4, settled: true as const, hits: [] };
		const insides = city.foot!.world.interiors;
		rules.ruins!.stand(
			{ buildings: { ...ALL_STAND, hurt: { [id]: fell } }, tears: NO_TEARS, thrown: [] },
			60_000
		);
		expect(insides.isClosed(id)).toBe(true);
		rules.ruins!.stand(undefined, 0);
		expect(insides.isClosed(id)).toBe(false);
	});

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

	it('changes no layout: the city 3 every test shares is still as made', async () => {
		const levels = (await import('../../core/city/levels')) as unknown as {
			freshMacrossCity: typeof macrossCity;
		};
		expect(macrossCity(3)).toEqual(levels.freshMacrossCity(3));
	});
});
