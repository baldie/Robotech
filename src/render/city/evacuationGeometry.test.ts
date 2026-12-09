import { describe, expect, it } from 'vitest';
import { dressCity } from '../../core/city/dressing';
import { evacuate } from '../../core/city/evacuation';
import { CITY } from '../../core/city/layout';
import { macrossCity } from '../../core/city/levels';
import { cityProxies } from '../../core/city/biome';
import {
	evacuationTriangles,
	fireGeometry,
	propGeometry,
	smokeGeometry
} from './evacuationGeometry';

const layout = macrossCity(11);
const run = (lowPower: boolean) => evacuate(layout, { lowPower }, dressCity(layout, { lowPower }));
const full = run(false);
const lite = run(true);

describe('the evacuation signs’ shapes (#336)', () => {
	it('stay a small share of the frame, and fewer on a phone', () => {
		// Measured at seed 11: about 9,000 desktop, 4,500 low power.
		expect(evacuationTriangles(full)).toBeLessThan(14_000);
		expect(evacuationTriangles(lite)).toBeLessThan(0.7 * evacuationTriangles(full));
	});

	it('keep every vertex inside the hold, under the girders, with its colours and indices in step', () => {
		const offenders: string[] = [];
		const g = smokeGeometry(full.smokes);
		for (const soup of [...g.puffs, ...g.hulls, propGeometry(full), fireGeometry(0)]) {
			expect(soup.colors.length / 4).toBe(soup.positions.length / 3);
			expect(Math.max(...soup.indices)).toBeLessThan(soup.positions.length / 3);
		}
		for (const soup of [...g.puffs, ...g.hulls])
			for (let i = 0; i < soup.positions.length; i += 3)
				if (soup.positions[i + 1]! > CITY.ceiling - CITY.girderDepth)
					offenders.push(`high ${soup.positions[i + 1]}`);
		expect(offenders).toEqual([]);
	});

	it('draw the same shapes every time', () => {
		expect(propGeometry(run(false)).positions).toEqual(propGeometry(full).positions);
	});
});

describe('the Evacuation signs, standard since #376', () => {
	it('leaves the collision boxes exactly as they were without the jam cars', () => {
		expect(cityProxies(layout, [])).toEqual(cityProxies(layout));
		// With them, every jam car is one more box.
		expect(cityProxies(layout, full.cars).length).toBe(
			cityProxies(layout).length + full.cars.length
		);
	});
});
