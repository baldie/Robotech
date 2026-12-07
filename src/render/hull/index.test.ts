import { describe, expect, it } from 'vitest';
import { hullShader } from './index';
import { HULLS } from './looks';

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
