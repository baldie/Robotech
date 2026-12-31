// The sun going down over the town (#4264): what is drawn follows the light, and the afternoon is as it was.
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import type { Matrix, Vector3, Vector4 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import { cityLayout } from '../../core/city/layout';
import { EARTH_TOWN } from '../../core/earth/town';
import { SUN_DOWN } from '../../core/earth/sunDown';
import { builtOf } from '../../core/world/locale';
import type { Waves } from '../../core/waves/waves';
import { pickCityAir } from '../city/cityAir';
import { cityLookOf, setCityAir } from '../city/haze';
import { CITY_LOOK } from '../city/looks';
import { createShadowRig } from '../city/shadowRig';
import { farMapFor, lightMatrix } from '../city/shadowMath';
import {
	movingLight,
	sunAt,
	TOWN_LIGHT,
	TOWN_LIGHTS,
	TOWN_SUN,
	townLookAt
} from '../city/townLight';
import { createDaySky } from './daySky';
import { createSunDown, SUN_STEPS } from './sunDownView';

const waves = (index: number, phase: Waves['phase'], phaseMs = 0): Waves => ({
	index,
	phase,
	phaseMs,
	escorts: []
});

const stage = () => {
	const scene = new Scene(new NullEngine());
	const light = movingLight();
	setCityAir(scene, pickCityAir('', false), null, light);
	const sky = createDaySky(scene, light.key, light.haze, TOWN_LIGHTS[0].sky);
	const paint = (name: string) => {
		const m = new ShaderMaterial(name, scene, 'x', { uniforms: ['key', 'haze'] });
		return m;
	};
	const wall = paint('wall');
	const read = (m: unknown, name: string) =>
		(m as { _vectors3: Record<string, Vector3> })._vectors3[name]?.asArray();
	return { scene, light, sky, wall, read, view: createSunDown(scene, light) };
};

const luma = ([r, g, b]: readonly [number, number, number]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

describe('the sun goes down, drawn (#4264)', () => {
	it('fights wave 1 in the very light there is without it, and touches nothing', () => {
		expect(movingLight()).toEqual(TOWN_LIGHT);
		expect(townLookAt(0)).toEqual(TOWN_LIGHTS[0]);
		sunAt(TOWN_LIGHTS[0].height).forEach((v, i) => expect(v).toBeCloseTo(TOWN_SUN[i]!, 12));
		const { view, wall, read } = stage();
		view.frame(waves(0, 'fighting'), 1000);
		expect(view.stats()).toEqual({ light: 0, moves: 0 });
		expect(read(wall, 'key')).toBeUndefined();
	});

	it('gives every paint, the sky and what is made later the new light, the sun in a few steps', () => {
		const { scene, view, wall, sky, read } = stage();
		// A copy of the look, as the town's views hold (city/biome playerLook).
		const held = { ...cityLookOf(scene) };
		for (let ms = 0; ms <= SUN_DOWN.changeMs + 100; ms += 50) view.frame(waves(0, 'quiet', ms), ms);
		expect(view.stats()).toEqual({ light: 1, moves: SUN_STEPS });
		const gold = TOWN_LIGHTS[1];
		expect(held.haze).toEqual(gold.haze);
		expect(held.key).toEqual(sunAt(gold.height));
		expect(held.sun).toMatchObject({ lit: gold.lit, shade: gold.shade, keep: gold.keep });
		expect(read(wall, 'haze')).toEqual(gold.haze);
		expect(read(sky.material, 'horizon')).toEqual(gold.haze);
		expect(read(sky.material, 'high')).toEqual(gold.sky.high);
		expect(scene.clearColor.r).toBe(gold.haze[0]);
		// Try again: the afternoon, to the number, and no other scene ever saw it change.
		view.frame(waves(0, 'fighting'), 0);
		expect(held.haze).toEqual(TOWN_LIGHT.haze);
		held.key.forEach((v, i) => expect(v).toBeCloseTo(TOWN_SUN[i]!, 12));
		expect(movingLight()).toEqual(TOWN_LIGHT);
	});

	it('turns the far shadow map with the sun, in what every wall already holds', () => {
		const engine = new NullEngine();
		// NullEngine calls itself WebGL 1, which gets no shadow maps.
		Object.defineProperty(engine, 'version', { get: () => 2 });
		const scene = new Scene(engine);
		const look = { ...CITY_LOOK, ...movingLight() };
		const rig = createShadowRig(scene, cityLayout(5), { lowPower: false, look });
		const wall = new ShaderMaterial('wall', scene, 'x', {});
		rig.receive(wall, 'city');
		const far = () => [...(wall['_matrices']['shadowM3'] as Matrix).asArray()];
		const tone = () => (wall['_vectors4']['shadowTone'] as Vector4).asArray();
		const [stood, shade] = [far(), tone()];
		const view = createSunDown(scene, look);
		view.frame(waves(0, 'fighting'), 0);
		expect(far()).toEqual(stood);
		view.frame(waves(1, 'quiet', SUN_DOWN.changeMs), 60_000);
		view.frame(waves(1, 'quiet', SUN_DOWN.changeMs), 120_000);
		expect(far()).not.toEqual(stood);
		expect(tone()).not.toEqual(shade);
		expect(tone()).toEqual([...TOWN_LIGHTS[2].shade, TOWN_LIGHTS[2].keep]);
		// Up again: the very map there was.
		view.frame(waves(0, 'fighting'), 0);
		far().forEach((v, i) => expect(v).toBeCloseTo(stood[i]!, 6));
		rig.dispose();
		engine.dispose();
	});

	it('keeps the ground lit and the shade light enough to see an Invid in, in every light', () => {
		const shaded = (k: number) => {
			const { shade, keep } = townLookAt(k);
			return luma(shade) * keep;
		};
		for (let k = 0; k <= 2; k += 0.125) {
			// Under 0.08 the shader calls level ground shaded by its own turn (shadowShader cityShadow).
			expect(sunAt(townLookAt(k).height)[1]).toBeGreaterThan(0.16);
			expect(shaded(k)).toBeGreaterThan(0.88 * shaded(0));
		}
	});

	it('holds the whole town in the far shadow map wherever the sun stands', () => {
		const { castTop } = EARTH_TOWN;
		const ground = builtOf(EARTH_TOWN);
		for (let k = 0; k <= 2; k += 1 / SUN_STEPS) {
			const key = sunAt(townLookAt(k).height);
			const far = farMapFor(EARTH_TOWN, key, true, true)!;
			const m = lightMatrix(new Float32Array(16), key, far.center, far);
			for (const x of [ground.x0, ground.x1])
				for (const y of [0, castTop])
					for (const z of [ground.z0, ground.z1]) {
						const at = (i: number) => x * m[i]! + y * m[4 + i]! + z * m[8 + i]! + m[12 + i]!;
						expect(Math.abs(at(0) - 0.5)).toBeLessThan(0.49);
						expect(Math.abs(at(1) - 0.5)).toBeLessThan(0.49);
						expect(at(2)).toBeGreaterThan(0);
						expect(at(2)).toBeLessThan(1);
					}
		}
	});
});
