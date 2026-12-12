import { describe, expect, it } from 'vitest';
import { cityLayout } from '../city/layout';
import { checkGone } from './gone.checks';

// A seeded sample of the city's River City cars (#1044); gone.sweep.test blows every one.
describe('a car blown to rubble leaves the world (#1044)', () => {
	it('no ray, contact or foot world finds it once it is gone', () => {
		const n = checkGone(cityLayout(7), (cars) => cars.filter((_, i) => i % 23 === 0));
		expect(n).toBeGreaterThan(5);
	});
});
