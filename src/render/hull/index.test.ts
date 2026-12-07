import { describe, expect, it } from 'vitest';
import '@babylonjs/core/Shaders/pbr.fragment';
import { ShaderStore } from '@babylonjs/core/Engines/shaderStore';
import { ROUGHNESS_POINT, hullShader } from './index';
import { HULLS } from './looks';
import { SURFACES, surfaceForDevice } from './surfaces';

describe('hullShader (#144)', () => {
	it('draws only the layers a look has', () => {
		const a = hullShader(HULLS.a).beforeLights;
		const b = hullShader(HULLS.b).beforeLights;
		const count = (s: string) => s.split('hullSeams(hp').length - 1;
		expect(count(a)).toBe(0);
		expect(count(b)).toBe(3);
		expect(a).toContain('float hullGrime = 0.0');
		expect(hullShader(HULLS.c).beforeLights).toContain('hullNoise(hp');
	});

	it('writes every number as a GLSL float', () => {
		const { beforeLights } = hullShader(HULLS.b);
		// An integer literal where a float is expected fails to compile in GLSL ES.
		expect(beforeLights).not.toMatch(/vec2\(\d+,/);
		expect(beforeLights).toContain('vec2(64.0, 16.0)');
	});

	it('carries the paint palette as linear colours', () => {
		const { definitions } = hullShader(HULLS.b);
		expect(definitions).toContain('#if HULLACCENT == 1');
		expect(definitions).toContain('const vec3 hullPaint[HULLPAINTS]');
		expect(definitions).not.toContain('188');
	});
});

describe('hullShader with surfaces (#183)', () => {
	const a = hullShader(HULLS.b, SURFACES.a);

	it('picks the plating by part, and the deck by normal and height on a carrier', () => {
		expect(a.definitions).toContain('#define HULLSURFACE');
		for (const part of ['#if HULLPART == 1', '#elif HULLPART == 2', '#elif HULLPART == 3']) {
			expect(a.beforeLights).toContain(part);
		}
		expect(a.beforeLights).toMatch(
			/if \(sy > 0\.5 && vNormalW\.y > 0\.0 && vPositionW\.y < -575\.0\)/
		);
		expect(a.beforeLights).toContain('hullRivets(hp');
		expect(a.beforeLights).toContain('hullHatch(hp');
		expect(a.beforeLights).toContain('hullDot(d');
	});

	it('takes every derivative before the part branches', () => {
		const body = a.beforeLights;
		const branch = body.indexOf('#if HULLPART');
		expect(body.lastIndexOf('fwidth(')).toBeLessThan(branch);
	});

	it('leaves the shader as it was without one', () => {
		const plain = hullShader(HULLS.b);
		expect(plain.definitions).not.toContain('#define HULLSURFACE');
		expect(plain.beforeLights).not.toContain('HULLPART');
		expect(hullShader(HULLS.b, null)).toEqual(plain);
	});

	it('drops the rivets, tie-downs and grain on low power', () => {
		const cheap = hullShader(HULLS.b, surfaceForDevice(SURFACES.a, true)).beforeLights;
		expect(cheap).not.toContain('hullRivets(hp');
		expect(cheap).not.toContain('hullDot(d');
		expect(cheap).not.toContain('Non-skid');
		expect(cheap).toContain('hullHatch(hp');
	});

	it('writes every number as a GLSL float', () => {
		for (const look of [SURFACES.a, SURFACES.b]) {
			const { beforeLights } = hullShader(HULLS.b, look);
			expect(beforeLights).not.toMatch(/vec[23]\(-?\d+[,)]/);
			expect(beforeLights).not.toMatch(/[<>*] -?\d+\)/);
			expect(beforeLights).not.toMatch(/NaN|Infinity/);
		}
	});
});

describe('the roughness splice point', () => {
	it('still matches the line in the Babylon PBR fragment shader', () => {
		const source = ShaderStore.ShadersStore['pbrPixelShader'];
		expect(source).toBeDefined();
		// The plugin manager strips the leading '!' and reads the rest as a regex.
		const point = new RegExp(ROUGHNESS_POINT.slice(1));
		expect(source!.match(new RegExp(point, 'g'))).toHaveLength(1);
	});
});
