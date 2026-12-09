import { describe, expect, it } from 'vitest';
import { dressCity } from '../../core/city/dressing';
import { evacuate } from '../../core/city/evacuation';
import { CITY } from '../../core/city/layout';
import { pickEvacuation } from '../../core/city/pick';
import { macrossCity } from '../../core/city/levels';
import { cityProxies } from '../../core/city/biome';
import { EXPERIMENTS } from '../../core/experiments';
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

describe('the Evacuation signs switch (#336)', () => {
	it('is off unless the link or the stored switch says on, and is an Experimental entry', () => {
		expect(pickEvacuation('')).toBe(false);
		expect(pickEvacuation('?evacuation=off')).toBe(false);
		expect(pickEvacuation('?evacuation=on')).toBe(true);
		const entry = EXPERIMENTS.find((e) => e.param === 'evacuation')!;
		expect(entry.issue).toBe(336);
		expect(entry.options.map((o) => o.value)).toEqual([null, 'on']);
	});

	it('leaves the collision boxes exactly as they were when off', () => {
		expect(cityProxies(layout, [])).toEqual(cityProxies(layout));
		// And on, every jam car is one more box.
		expect(cityProxies(layout, full.cars).length).toBe(
			cityProxies(layout).length + full.cars.length
		);
	});
});
