import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import { EARTH_TOWN, TOWN } from '../../core/earth/town';
import { builtOf } from '../../core/world/locale';
import { BACKDROP_GROUP } from '../groups';
import { shadowOptOut } from '../shadowPolicy';
import { createDaySky } from '../sky/daySky';
import { pickCityAir } from './cityAir';
import { cityLookOf, hazeAmount, setCityAir } from './haze';
import { CITY_LOOK } from './looks';
import { shadowTone } from './shadowLook';
import { farMapFor, lightMatrix, pilotMapFor } from './shadowMath';
import { TOWN_LIGHT, TOWN_SUN } from './townLight';

describe("the Earth town's light (#2890)", () => {
	it('is a low sun that still lights the ground and both ways a wall can face', () => {
		expect(Math.hypot(...TOWN_SUN)).toBeCloseTo(1, 9);
		const up = (Math.asin(TOWN_SUN[1]) * 180) / Math.PI;
		expect(up).toBeGreaterThan(10);
		expect(up).toBeLessThan(25);
		// Under 0.08 the shader calls a face shaded by its own turn (shadowShader cityShadow).
		expect(TOWN_SUN[1]).toBeGreaterThan(0.16);
		// The main street runs along x: its shadows fall across it, and the walls ahead are lit.
		expect(Math.abs(TOWN_SUN[2])).toBeGreaterThan(Math.abs(TOWN_SUN[0]));
		expect(TOWN_SUN[0]).toBeLessThan(-0.3);
	});

	it('reaches the town alone: the city beside it keeps its look, to the number', () => {
		const engine = new NullEngine();
		const [town, city] = [new Scene(engine), new Scene(engine)];
		const air = pickCityAir('', false);
		setCityAir(town, air, null, TOWN_LIGHT);
		setCityAir(city, air);
		expect(cityLookOf(town)).toMatchObject(TOWN_LIGHT);
		expect(cityLookOf(city)).toEqual({
			...CITY_LOOK,
			hazeRange: [air.hazeNear, CITY_LOOK.hazeRange[1], CITY_LOOK.hazeRange[2]]
		});
		expect(cityLookOf(city).sun).toBeUndefined();
		expect(shadowTone(0.7, TOWN_LIGHT.sun)).not.toEqual(shadowTone(0.7));
		expect(pilotMapFor(false).size).toBe(256);
		engine.dispose();
	});

	it('is clear along the street and leaves the town barely there from the far edge', () => {
		expect(hazeAmount(100, TOWN_LIGHT)).toBe(0);
		const across = EARTH_TOWN.ground.x1 + TOWN.mainReach;
		expect(hazeAmount(across, TOWN_LIGHT)).toBeGreaterThan(0.85);
		expect(hazeAmount(across, TOWN_LIGHT)).toBeLessThan(1);
	});

	it('holds the whole place, up to its tallest roof, in the far shadow map', () => {
		const { castTop } = EARTH_TOWN;
		const ground = builtOf(EARTH_TOWN);
		for (const lowPower of [false, true]) {
			const far = farMapFor(EARTH_TOWN, TOWN_SUN, lowPower, true)!;
			const m = lightMatrix(new Float32Array(16), TOWN_SUN, far.center, far);
			for (const x of [ground.x0, ground.x1])
				for (const y of [0, castTop])
					for (const z of [ground.z0, ground.z1]) {
						const at = (k: number) => x * m[k]! + y * m[4 + k]! + z * m[8 + k]! + m[12 + k]!;
						expect(Math.abs(at(0) - 0.5)).toBeLessThan(0.49);
						expect(Math.abs(at(1) - 0.5)).toBeLessThan(0.49);
						expect(at(2)).toBeGreaterThan(0);
						expect(at(2)).toBeLessThan(1);
					}
		}
	});

	it('has its sky behind everything, casting nothing', () => {
		const engine = new NullEngine();
		const sky = createDaySky(new Scene(engine), TOWN_SUN, TOWN_LIGHT.haze);
		expect(sky.renderingGroupId).toBe(BACKDROP_GROUP);
		expect(sky.infiniteDistance).toBe(true);
		expect(shadowOptOut(sky)?.reason).toBe('sky');
		engine.dispose();
	});
});
