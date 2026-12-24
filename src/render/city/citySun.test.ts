import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import { CITY, cityLayout } from '../../core/city/layout';
import { EXPERIMENTS } from '../../core/experiments';
import { pickCityAir, PLAIN_AIR } from './cityAir';
import { CITY_SUN } from './citySun';
import { SDF1_HOLD } from '../../core/world/locale';
import { cityLookOf, setCityAir } from './haze';
import { CITY_LOOK } from './looks';
import { shadowHulls } from './shadowHull';
import { cascadeCenter, cascadesFor, farMapFor, lightMatrix } from './shadowMath';
import { createShadowRig } from './shadowRig';

describe('building shadows (#2442)', () => {
	it('is standard (#2625): no Experimental entry, whatever the city’s air', () => {
		expect(EXPERIMENTS.some((e) => e.param === 'citysun')).toBe(false);
		const scene = new Scene(new NullEngine());
		for (const air of [pickCityAir('', false), pickCityAir('', true), PLAIN_AIR]) {
			setCityAir(scene, air);
			expect(cityLookOf(scene).key).toBe(CITY_SUN);
		}
		scene.dispose();
	});

	it('slants 20 to 30 degrees, and grazes no wall', () => {
		const off = (Math.acos(CITY_SUN[1]) * 180) / Math.PI;
		expect(off).toBeGreaterThanOrEqual(20);
		expect(off).toBeLessThanOrEqual(30.001);
		expect(Math.hypot(...CITY_SUN)).toBeCloseTo(1, 9);
		// The light before it (#334) grazed at 0.302: less, and a ledge's shadow saws.
		expect(Math.min(Math.abs(CITY_SUN[0]), Math.abs(CITY_SUN[2]))).toBeGreaterThan(0.3);
	});

	it('keeps the street inside every cascade’s depth from a craft under the ceiling', () => {
		// Past the end of a map's depth a point reads as shadowed by nothing.
		for (const lowPower of [false, true])
			for (const c of cascadesFor(lowPower, true))
				for (let turn = 0; turn < 8; turn++) {
					const a = (turn * Math.PI) / 4;
					const eye = { x: 0, y: CITY.ceiling, z: 0 };
					const ahead = { x: Math.cos(a), z: Math.sin(a) };
					const center = cascadeCenter([0, 0, 0], eye, ahead, c);
					const m = lightMatrix(new Float32Array(16), CITY_SUN, center, c);
					for (let x = -1200; x <= 1200; x += 100)
						for (let z = -1200; z <= 1200; z += 100) {
							const at = (k: number) => x * m[k]! + z * m[8 + k]! + m[12 + k]!;
							if (Math.max(Math.abs(at(0) - 0.5), Math.abs(at(1) - 0.5)) > 0.5) continue;
							expect(at(2)).toBeGreaterThan(0);
							expect(at(2)).toBeLessThan(1);
						}
				}
	});

	it('holds the whole hold in the far map, floor to ceiling, on every device', () => {
		for (const lowPower of [false, true]) {
			const far = farMapFor(SDF1_HOLD, CITY_SUN, lowPower, true)!;
			const m = lightMatrix(new Float32Array(16), CITY_SUN, far.center, far);
			for (const x of [CITY.x0, CITY.x1])
				for (const y of [0, CITY.ceiling])
					for (const z of [CITY.z0, CITY.z1]) {
						const at = (k: number) => x * m[k]! + y * m[4 + k]! + z * m[8 + k]! + m[12 + k]!;
						expect(Math.abs(at(0) - 0.5)).toBeLessThan(0.49);
						expect(Math.abs(at(1) - 0.5)).toBeLessThan(0.49);
						expect(at(2)).toBeGreaterThan(0);
						expect(at(2)).toBeLessThan(1);
					}
		}
		expect(farMapFor(SDF1_HOLD, CITY_SUN, false, false)).toBeNull();
		expect(farMapFor(SDF1_HOLD, CITY_SUN, false, true, 2048)!.size).toBe(2048);
	});
});

describe('the far map (#2442)', () => {
	const layout = cityLayout(5);
	const setup = (webgl: number) => {
		const engine = new NullEngine();
		// NullEngine calls itself WebGL 1, which gets no maps.
		Object.defineProperty(engine, 'version', { get: () => webgl });
		const scene = new Scene(engine);
		scene.activeCamera = new FreeCamera('eye', new Vector3(0, 60, 0), scene);
		const rig = createShadowRig(scene, layout, { lowPower: false, look: CITY_LOOK });
		return { engine, scene, rig };
	};
	it('is drawn once, and again only for a fallen building or a lost context', () => {
		const { engine, scene, rig } = setup(2);
		const passes = () => rig.stats().far!.passes;
		const settle = () => {
			for (let i = 0; i < 4; i++) scene.render();
			return passes();
		};
		const first = settle();
		expect(first).toBeGreaterThan(0);
		scene.activeCamera!.position.x = 300;
		expect(settle()).toBe(first);
		rig.fell(shadowHulls(layout)[0]!.buildings[0]!.id);
		expect(settle()).toBe(first + 1);
		rig.stand();
		expect(settle()).toBe(first + 2);
		engine.onContextRestoredObservable.notifyObservers(engine);
		expect(settle()).toBe(first + 3);
		rig.dispose();
		scene.dispose();
	});

	it('is what a full-shadow shader reads past the cascades, and is not there on WebGL 1', () => {
		const { scene, rig } = setup(2);
		const m = new ShaderMaterial('m', scene, { vertexSource: '', fragmentSource: '' }, {});
		rig.receive(m, 'city');
		expect(rig.mode).toBe('full');
		expect(m['_textures']['shadowMap3']).toBeDefined();
		rig.dispose();
		scene.dispose();
		const old = setup(1);
		expect(old.rig.mode).toBe('contact');
		expect(old.rig.stats().far).toBeNull();
		old.rig.dispose();
		old.scene.dispose();
	});
});
