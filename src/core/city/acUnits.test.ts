import { EXPERIMENTS } from '../experiments';
import { describe, expect, it } from 'vitest';
import { GATHER_SLACK, trianglesFrom } from '../city/budget';
import { AC_UNITS, acUnits, pickAcUnits } from './acUnits';
import {
	acCity,
	expectFalls,
	expectHung,
	expectShortAndSquare,
	kindOf,
	kindsThatHold
} from './acUnits.checks';

// Air conditioners on the walls (#1060), on a seeded sample: one city's every
// unit, and one building of every kind they hang on badly hurt.
// acUnits.sweep.test.ts runs every seed of the sweep.

const city = acCity(3);

describe('the air conditioners on the walls (#1060)', () => {
	it('hang on every kind of building that can hold them', () => {
		const have = new Set(city.desktop.map((u) => kindOf(city.layout, u)));
		for (const kind of kindsThatHold(city.layout)) expect(have.has(kind), kind).toBe(true);
		// Never on a round wall, a curtain wall, fins or a blank one.
		for (const kind of have) {
			expect(kind).not.toMatch(/\/(cylinder|chamfer)\//);
			expect(kind).not.toMatch(/\/(curtain|fins|plain)$/);
		}
	});

	it('each hangs under a real pane, flush on its wall, clear of everything, over a clear fall', () => {
		// A sample: one building of every kind, and every seventh building.
		const first = new Map<string, number>();
		for (const u of city.desktop)
			if (!first.has(kindOf(city.layout, u))) first.set(kindOf(city.layout, u), u.building);
		const sample = new Set([...first.values()]);
		const pick = (u: { building: number }) => sample.has(u.building) || u.building % 7 === 0;
		expectHung(city, city.desktop.filter(pick), false);
		expectHung(city, city.lowPower.filter(pick), true);
	});

	it('hang only on short, squarish buildings: no high rise, nothing round, no slab (#1083)', () => {
		expectShortAndSquare(city, city.desktop);
		expectShortAndSquare(city, city.lowPower);
		expect(city.desktop.length).toBeGreaterThan(0);
	});

	it('are the same for the same city, and a phone hangs about half', () => {
		const again = acUnits(city.layout, city.floor, { lowPower: false });
		expect(again.map((u) => u.placement)).toEqual(city.desktop.map((u) => u.placement));
		expect(city.lowPower.length).toBeLessThan(city.desktop.length * 0.65);
		expect(city.lowPower.length).toBeGreaterThan(city.desktop.length * 0.35);
	});

	it('fall off the wall that was hit, land crushed on the floor, and go with the building', () => {
		expectFalls(city);
	});

	it('are drawn near the eye only', () => {
		expect(AC_UNITS.item).toBe('acunit/unit');
		const units = city.desktop.map((u) => u.placement);
		const far = trianglesFrom(units, [0, 2000, 0], false, GATHER_SLACK);
		expect(far).toBe(0);
	});

	it('`?acunits=off` is the kill switch', () => {
		expect(pickAcUnits('')).toBe(true);
		expect(pickAcUnits('?acunits=on')).toBe(true);
		expect(pickAcUnits('?acunits=off')).toBe(false);
		expect(pickAcUnits('?acunits=0')).toBe(false);
	});

	it('is no longer an Experimental entry (David, #1176)', () => {
		expect(EXPERIMENTS.find((e) => e.param === 'acunits')).toBeUndefined();
	});
});
