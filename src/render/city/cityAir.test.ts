import { describe, expect, it } from 'vitest';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';
import { EXPERIMENTS } from '../../core/experiments';
import { createBloom } from '../bloom';
import { BLOOMS } from '../bloom/looks';
import { foeCelMaterial } from '../foeCel';
import { FAR_HAZE_NEAR, film, pickCityAir, TODAYS_AIR } from './cityAir';
import { createFilmPass } from './filmPass';
import { cityLookOf, hazeAmount, setCityAir } from './haze';
import { CityHazePlugin } from './hazePlugin';
import { CITY_LOOK } from './looks';

describe('the city’s air (#2441)', () => {
	it('is an Experimental choice whose first option is today’s look', () => {
		const entry = EXPERIMENTS.find((e) => e.param === 'cityair')!;
		expect(entry.options.map((o) => o.value)).toEqual([null, 'far', 'film']);
		for (const search of ['', '?cityair=off', '?cityair=nope'])
			expect(pickCityAir(search, false)).toBe(TODAYS_AIR);
	});

	it('gives a low-power device the haze and no extra pass', () => {
		expect(pickCityAir('?cityair=film', false)).toEqual({ hazeNear: FAR_HAZE_NEAR, film: true });
		expect(pickCityAir('?cityair=film', true)).toEqual({ hazeNear: FAR_HAZE_NEAR, film: false });
		expect(pickCityAir('?cityair=far', false).film).toBe(false);
	});

	it('clears the near blocks and leaves the far end as deep as today', () => {
		const scene = new Scene(new NullEngine());
		expect(cityLookOf(scene)).toBe(CITY_LOOK);
		setCityAir(scene, pickCityAir('?cityair=far', false));
		const look = cityLookOf(scene);
		expect(hazeAmount(250)).toBeGreaterThan(0);
		expect(hazeAmount(250, look)).toBe(0);
		expect(hazeAmount(2000, look)).toBe(hazeAmount(2000));
		// What takes the haze without being handed a look follows the scene's.
		expect(foeCelMaterial(scene)['_vectors3']['hazeRange'].x).toBe(FAR_HAZE_NEAR);
		const plugin = new CityHazePlugin(new StandardMaterial('m', scene));
		expect(plugin['look'].hazeRange[0]).toBe(FAR_HAZE_NEAR);
		setCityAir(scene, TODAYS_AIR);
		expect(cityLookOf(scene)).toBe(CITY_LOOK);
		scene.dispose();
	});

	it('darkens the darks, holds the middle, and clips nothing', () => {
		expect(film(0)).toBe(0);
		expect(film(1)).toBeCloseTo(1, 6);
		expect(film(0.2)).toBeLessThan(0.16);
		expect(Math.abs(film(0.5) - 0.5)).toBeLessThan(0.03);
		let last = 0;
		for (let c = 1 / 255; c <= 1; c += 1 / 255) {
			expect(film(c)).toBeGreaterThan(last);
			last = film(c);
		}
		expect(film(254 / 255)).toBeLessThan(1);
	});

	it('draws last, behind a rebuilt bloom too, and only while shown', () => {
		const engine = new NullEngine({
			renderWidth: 1920,
			renderHeight: 1080,
			textureSize: 512,
			deterministicLockstep: false,
			lockstepMaxSteps: 1
		});
		const scene = new Scene(engine);
		const camera = new FreeCamera('c', Vector3.Zero(), scene);
		const names = () => camera._postProcesses.filter((p) => !!p).map((p) => p!.name);
		createBloom(scene, camera, BLOOMS.b);
		const bloom = names();
		const pass = createFilmPass(scene, camera);
		expect(names()).toEqual(bloom);
		pass.show(true);
		expect(names()).toEqual([...bloom, 'city film']);
		engine.setSize(3840, 2160);
		expect(names().at(-1)).toBe('city film');
		expect(names()).toHaveLength(bloom.length + 1);
		pass.show(false);
		expect(names()).not.toContain('city film');
		scene.dispose();
	});
});
