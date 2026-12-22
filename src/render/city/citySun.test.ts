import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import { CITY, cityLayout } from '../../core/city/layout';
import { EXPERIMENTS } from '../../core/experiments';
import { pickCityAir, TODAYS_AIR } from './cityAir';
import { CITY_SUNS, pickCitySun, TODAYS_SUN } from './citySun';
import { cityLookOf, setCityAir } from './haze';
import { CITY_LOOK } from './looks';
import { shadowTone } from './shadowLook';
import { shadowHulls } from './shadowHull';
import { cascadeCenter, cascadesFor, farMapFor, lightMatrix } from './shadowMath';
import { createShadowRig, type ShadowRig } from './shadowRig';
import { FAR_SHADOW_DEFINE } from './shadowShader';

const suns = Object.values(CITY_SUNS);

describe('building shadows (#2442)', () => {
	it('is an Experimental choice whose first option is today’s look', () => {
		const entry = EXPERIMENTS.find((e) => e.param === 'citysun')!;
		expect(entry.options.map((o) => o.value)).toEqual([null, ...Object.keys(CITY_SUNS)]);
		for (const search of ['', '?citysun=off', '?citysun=nope'])
			expect(pickCitySun(search)).toBe(TODAYS_SUN);
	});

	it('slants 20 to 30 degrees, and grazes no wall more than today’s light does', () => {
		const today = new Vector3(...CITY_LOOK.key).normalize();
		const grazed = Math.min(Math.abs(today.x), Math.abs(today.z));
		for (const { key } of suns) {
			const off = (Math.acos(key[1]) * 180) / Math.PI;
			expect(off).toBeGreaterThanOrEqual(20);
			expect(off).toBeLessThanOrEqual(30.001);
			expect(Math.min(Math.abs(key[0]), Math.abs(key[2]))).toBeGreaterThan(grazed - 0.005);
		}
	});

	it('goes with either City air, and leaves the look alone when off', () => {
		const scene = new Scene(new NullEngine());
		const film = pickCityAir('?cityair=film', false);
		setCityAir(scene, film, CITY_SUNS.long);
		expect(cityLookOf(scene).hazeRange[0]).toBe(film.hazeNear);
		expect(cityLookOf(scene).key).toBe(CITY_SUNS.long.key);
		setCityAir(scene, TODAYS_AIR, CITY_SUNS.angled);
		expect(cityLookOf(scene).hazeRange).toEqual(CITY_LOOK.hazeRange);
		setCityAir(scene, TODAYS_AIR, TODAYS_SUN);
		expect(cityLookOf(scene)).toBe(CITY_LOOK);
		scene.dispose();
	});

	it('deepens the shade, never to black', () => {
		const today = shadowTone(CITY_LOOK.bands[1])[3];
		const long = shadowTone(CITY_LOOK.bands[1], CITY_SUNS.long.keep)[3];
		expect(long).toBeLessThan(today);
		expect(long).toBeGreaterThan(0.3);
	});

	it('keeps the street inside every cascade’s depth from a craft under the ceiling', () => {
		// Past the end of a map's depth a point reads as shadowed by nothing.
		for (const { key } of suns)
			for (const lowPower of [false, true])
				for (const c of cascadesFor(lowPower, true, true))
					for (let turn = 0; turn < 8; turn++) {
						const a = (turn * Math.PI) / 4;
						const eye = { x: 0, y: CITY.ceiling, z: 0 };
						const ahead = { x: Math.cos(a), z: Math.sin(a) };
						const center = cascadeCenter([0, 0, 0], eye, ahead, c);
						const m = lightMatrix(new Float32Array(16), key, center, c);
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
		for (const { key } of suns)
			for (const lowPower of [false, true]) {
				const far = farMapFor(key, lowPower, true)!;
				const m = lightMatrix(new Float32Array(16), key, far.center, far);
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
		expect(farMapFor(suns[0]!.key, false, false)).toBeNull();
		expect(farMapFor(suns[0]!.key, false, true, 2048)!.size).toBe(2048);
	});
});

describe('the far map (#2442)', () => {
	const layout = cityLayout(5);
	const setup = (far: boolean) => {
		const engine = new NullEngine();
		// NullEngine calls itself WebGL 1, which gets no maps.
		Object.defineProperty(engine, 'version', { get: () => 2 });
		const scene = new Scene(engine);
		scene.activeCamera = new FreeCamera('eye', new Vector3(0, 60, 0), scene);
		const look = { ...CITY_LOOK, key: CITY_SUNS.long.key };
		const rig = createShadowRig(scene, layout, { lowPower: false, look, far });
		return { engine, scene, rig };
	};
	const receiver = (scene: Scene, rig: ShadowRig) => {
		const m = new ShaderMaterial('m', scene, { vertexSource: '', fragmentSource: '' }, {});
		rig.receive(m, 'city');
		return m.options.defines;
	};

	it('is drawn once, and again only for a fallen building or a lost context', () => {
		const { engine, scene, rig } = setup(true);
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
		expect(receiver(scene, rig)).toContain(FAR_SHADOW_DEFINE);
		rig.dispose();
		scene.dispose();
	});

	it('is not there, nor in any shader, with the option off', () => {
		const { scene, rig } = setup(false);
		expect(rig.stats().far).toBeNull();
		expect(receiver(scene, rig)).not.toContain(FAR_SHADOW_DEFINE);
		rig.dispose();
		scene.dispose();
	});
});
