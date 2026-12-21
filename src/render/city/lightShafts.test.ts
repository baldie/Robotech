import { describe, expect, it } from 'vitest';
import { holdDress } from '../../core/city/holdDress';
import { CITY } from '../../core/city/layout';
import { macrossCity } from '../../core/city/levels';
import { BLOOMS } from '../bloom/looks';
import { lightSeed } from './holdDress';
import {
	pickLightShafts,
	SHAFT_AIR,
	SHAFTS,
	shaftDirection,
	shaftLength,
	shaftsOf
} from './lightShafts';
import { CITY_LOOK } from './looks';
import { ATMOS_DECL, cityFragment, SIGN_FRAGMENT } from './shader';

const dress = holdDress(macrossCity(5));

describe('ceiling light shafts (#2248)', () => {
	it('is off unless asked for', () => {
		expect(pickLightShafts('')).toBe(false);
		expect(pickLightShafts('?shafts=off')).toBe(false);
		expect(pickLightShafts('?shafts=on')).toBe(true);
		// Today's look carries no atmosphere: the `atmos` uniform stays zero.
		expect(CITY_LOOK.atmosphere).toBeUndefined();
	});

	it('throws shafts only from lit bays, inside them, in their light seed', () => {
		const shafts = shaftsOf(dress);
		const lit = dress.bays.filter((b) => b.light !== 'dark');
		expect(lit.length).toBeGreaterThan(0);
		expect(shafts.length).toBe(
			lit.reduce((n, b) => n + SHAFTS.perBay[b.light as 'strips' | 'rounds' | 'panels'], 0)
		);
		for (const s of shafts) {
			const bay = lit.find((b) => s.x > b.x0 && s.x < b.x1 && s.z > b.z0 && s.z < b.z1);
			expect(bay, `shaft at ${s.x}, ${s.z}`).toBeDefined();
			// The same seed the ceiling's shader blinks the bay's lights by (#743).
			expect(s.seed).toBe(lightSeed(bay!.light, bay!.seed));
			expect(s.half).toBeGreaterThan(0);
		}
	});

	it('is the same ceiling every time for one city', () => {
		expect(shaftsOf(holdDress(macrossCity(5)))).toEqual(shaftsOf(dress));
	});

	it('falls away from the daylight, from the ceiling to just over the street', () => {
		const dir = shaftDirection(CITY_LOOK.key);
		expect(Math.hypot(...dir)).toBeCloseTo(1, 6);
		expect(dir[1]).toBeLessThan(-0.5);
		// Its foot lands SHAFTS.foot over the street.
		expect(CITY.ceiling + dir[1] * shaftLength(dir)).toBeCloseTo(SHAFTS.foot, 3);
	});

	it('screen-blends too little to lift an unlit face past bloom (#1248)', () => {
		// dst + src·(1 − dst): a face this far under the threshold stays under it.
		const lowest = Math.min(...Object.values(BLOOMS).map((l) => l.threshold));
		const under = lowest - 0.03;
		expect(under + SHAFTS.strength * (1 - under)).toBeLessThan(lowest);
	});

	it('draws the fog in the city and its signs, from the look only', () => {
		expect(SHAFT_AIR.fog).toBeGreaterThan(0);
		expect(SHAFT_AIR.fog).toBeLessThan(0.5);
		for (const src of [cityFragment('off'), cityFragment('full'), SIGN_FRAGMENT]) {
			expect(src).toContain(ATMOS_DECL);
			expect(src).toContain('atmosHaze(');
		}
	});
});
