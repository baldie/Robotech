import { describe, expect, it } from 'vitest';
import { dressCity } from '../../core/city/dressing';
import { evacuate } from '../../core/city/evacuation';
import { CITY } from '../../core/city/layout';
import { macrossCity } from '../../core/city/levels';
import { cityProxies } from '../../core/city/biome';
import { evacuationTriangles, propGeometry } from './evacuationGeometry';

const layout = macrossCity(11);
const run = (lowPower: boolean) => evacuate(layout, { lowPower }, dressCity(layout, { lowPower }));
const full = run(false);
const lite = run(true);

describe('the evacuation signs’ shapes (#336)', () => {
	it('stay a small share of the frame, and fewer on a phone', () => {
		expect(evacuationTriangles(full)).toBeLessThan(14_000);
		expect(evacuationTriangles(lite, true)).toBeLessThan(0.7 * evacuationTriangles(full));
	});

	it('keep their colours and indices in step, every vertex low on the ground', () => {
		const soup = propGeometry(full);
		expect(soup.colors.length / 4).toBe(soup.positions.length / 3);
		expect(Math.max(...soup.indices)).toBeLessThan(soup.positions.length / 3);
		for (let i = 1; i < soup.positions.length; i += 3)
			expect(soup.positions[i]!).toBeLessThan(CITY.ceiling - CITY.girderDepth);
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
