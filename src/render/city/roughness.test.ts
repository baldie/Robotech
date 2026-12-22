import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import { EXPERIMENTS } from '../../core/experiments';
import { ASPHALT_BROAD, ASPHALT_FINE, ASPHALT_WEAR } from './asphalt';
import { cityMaterial } from './index';
import { CITY_LOOK } from './looks';
import { pickCityRough, ROUGH_CAP, ROUGH_SCALES, roughDefines } from './roughness';
import { cityFragment } from './shader';

describe('road and concrete wear (#2444)', () => {
	it('is standard (#2625): no Experimental entry, and `?cityrough=off` turns it off', () => {
		expect(EXPERIMENTS.some((e) => e.param === 'cityrough')).toBe(false);
		for (const lowPower of [false, true]) {
			for (const search of ['', '?cityrough=worn', '?cityrough=nope'])
				expect(pickCityRough(search, lowPower)).toEqual({ lite: lowPower });
			expect(pickCityRough('?cityrough=off', lowPower)).toBeNull();
		}
	});

	it('reads the noise once on a low-power device, twice elsewhere', () => {
		const lite = (low: boolean) => roughDefines(pickCityRough('', low)!);
		expect(lite(true)).toContain('#define ROUGH_LITE');
		expect(lite(false)).not.toContain('#define ROUGH_LITE');
	});

	it('is in the street’s shader only, and in none when off', () => {
		const scene = new Scene(new NullEngine());
		const rough = pickCityRough('', false)!;
		const defines = (on: boolean, shaded: boolean) =>
			cityMaterial(scene, 'm', on ? { ...CITY_LOOK, rough } : CITY_LOOK, { shaded }).options
				.defines;
		expect(defines(true, true)).toContain('#define ROUGH');
		expect(defines(true, false).join()).not.toContain('ROUGH');
		expect(defines(false, true).join()).not.toContain('ROUGH');
		scene.dispose();
	});

	it('leaves nothing in the shader outside its define, and lies under the glints and the ink', () => {
		for (const mode of ['off', 'contact', 'full'] as const) {
			const src = cityFragment(mode);
			// The source with no ROUGH defined: every line inside its #ifdef dropped.
			const open: string[] = [];
			const without = src.split('\n').filter((line) => {
				if (/^\s*#if/.test(line)) open.push(line);
				const kept = !open.some((l) => l.trim() === '#ifdef ROUGH');
				if (/^\s*#endif/.test(line)) open.pop();
				return kept;
			});
			expect(open).toHaveLength(0);
			expect(without.length).toBeLessThan(src.split('\n').length);
			expect(without.join('\n')).not.toMatch(/ROUGH|\brough[A-Z]|stony|\bshine\b/);
			const laid = src.indexOf('float stony');
			expect(laid).toBeGreaterThan(src.indexOf('color *= lit;'));
			expect(laid).toBeLessThan(src.indexOf('color = mix(color, inked('));
			expect(laid).toBeLessThan(src.indexOf('glass * glint);'));
		}
	});

	it('never lines up with the road’s own repeats, and never reaches bloom', () => {
		for (const a of ROUGH_SCALES)
			for (const b of [...ROUGH_SCALES, ASPHALT_FINE, ASPHALT_WEAR, ASPHALT_BROAD])
				if (a > b) expect(a % b).toBeGreaterThan(0.5);
		expect(ROUGH_CAP).toBeLessThan(0.92);
	});
});
