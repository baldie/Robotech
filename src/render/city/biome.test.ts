import { describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { defaultGrazeTuning } from '../../core/collision/graze';
import { cityProxies } from '../../core/city/biome';
import { cityLayout } from '../../core/city/layout';
import { loadCityBiome } from './biome';

describe('loadCityBiome', () => {
	it('hands back the boxes it collides with, for the graze debug overlay', () => {
		const scene = new Scene(new NullEngine());
		const city = loadCityBiome(scene, '?cityseed=3', { lowPower: true, graze: defaultGrazeTuning });
		expect(city.seed).toBe(3);
		expect(city.proxies).toEqual(cityProxies(cityLayout(3)));
		// No inside is built unless asked for (#217).
		expect(city.interior).toBeNull();
	});

	it('builds one building inside, and only that one, for ?interior=', () => {
		const scene = new Scene(new NullEngine());
		const before = scene.meshes.length;
		const plain = loadCityBiome(scene, '?cityseed=3', {
			lowPower: true,
			graze: defaultGrazeTuning
		});
		const cityMeshes = scene.meshes.length - before;
		const city = loadCityBiome(scene, '?cityseed=3&interior=4&floor=1', {
			lowPower: true,
			graze: defaultGrazeTuning
		});
		expect(plain.interior).toBeNull();
		expect(city.interior!.building).toBe(4);
		expect(city.interior!.interiors.built).toBe(1);
		const added = scene.meshes.length - before - 2 * cityMeshes;
		expect(added).toBe(city.interior!.meshes.meshes.length);
		const view = city.interior!.view(16);
		expect(view.eye.y).toBeGreaterThan(4);
		city.interior!.dispose();
		expect(scene.meshes.length - before).toBe(2 * cityMeshes);
	});
});
