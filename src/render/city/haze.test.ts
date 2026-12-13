import { describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Scene } from '@babylonjs/core/scene';
import { defaultPixelShader } from '@babylonjs/core/Shaders/default.fragment';
import { HAZE_GLSL, HAZE_UNIFORMS, hazeAmount, hazed } from './haze';
import { CityHazePlugin, cityHaze, isCityHazed } from './hazePlugin';
import { CITY_LOOK } from './looks';

const [near, far, most] = CITY_LOOK.hazeRange;

describe('the city’s shared haze (#1134)', () => {
	it('leaves a thing inside the near distance as it is', () => {
		for (const d of [0, 10, near / 2, near]) expect(hazeAmount(d)).toBe(0);
		expect(hazed([0, 0, 0], near)).toEqual([0, 0, 0]);
	});

	it('takes the whole of the haze at the far end, and past it', () => {
		expect(hazeAmount(far)).toBeCloseTo(most, 12);
		expect(hazeAmount(far * 3)).toBeCloseTo(most, 12);
		const black = hazed([0, 0, 0], far);
		CITY_LOOK.haze.forEach((c, i) => expect(black[i]).toBeCloseTo(c * most, 12));
	});

	it('builds without a step in between', () => {
		let last = 0;
		for (let d = near; d <= far; d += 10) {
			const h = hazeAmount(d);
			expect(h).toBeGreaterThanOrEqual(last);
			expect(h - last).toBeLessThan(0.02);
			last = h;
		}
	});

	it('is the same smoothstep in GLSL, on the uniforms it names', () => {
		expect(HAZE_GLSL).toContain('smoothstep(hazeRange.x, hazeRange.y, d) * hazeRange.z');
		for (const u of HAZE_UNIFORMS) expect(HAZE_GLSL).toContain(`uniform vec3 ${u};`);
	});

	it('plugs into a standard material once, and is what isCityHazed looks for', () => {
		const scene = new Scene(new NullEngine());
		const m = new StandardMaterial('m', scene);
		expect(isCityHazed(m)).toBe(false);
		cityHaze(cityHaze(m));
		expect(isCityHazed(m)).toBe(true);
		expect(m.pluginManager!['_plugins'].filter((p) => p instanceof CityHazePlugin)).toHaveLength(1);
		const shader = (uniforms: string[]) =>
			new ShaderMaterial('s', scene, { vertexSource: '', fragmentSource: '' }, { uniforms });
		expect(isCityHazed(shader(['world', ...HAZE_UNIFORMS]))).toBe(true);
		expect(isCityHazed(shader(['world', 'hazeRange']))).toBe(false);
		scene.dispose();
	});

	it('reads names the standard material’s fragment shader has', () => {
		const code = new CityHazePlugin(
			new StandardMaterial('m', new Scene(new NullEngine()))
		).getCustomCode('fragment')!;
		const [point] = Object.keys(code);
		const source = defaultPixelShader.shader;
		expect(source).toContain(`#define ${point}`);
		for (const name of ['vPositionW', 'vEyePosition', 'vec4 color']) expect(source).toContain(name);
	});
});
