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
	});
});
