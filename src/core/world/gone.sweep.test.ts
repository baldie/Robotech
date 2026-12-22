import { describe, expect, it } from 'vitest';
import { cityLayout } from '../city/layout';
import { macrossCity } from '../city/levels';
import { checkGone } from './gone.checks';

// Every River City car of each city (#1044): the exhaustive case behind gone.test.
describe.each([
	['cityLayout(7)', () => cityLayout(7)],
	['macrossCity(7)', () => macrossCity(7)],
	['macrossCity(31)', () => macrossCity(31)]
])('every car of %s, blown, leaves the world', (_name, make) => {
	it('no ray, contact or foot world finds it once it is gone', () => {
		expect(checkGone(make(), (cars) => cars)).toBeGreaterThan(0);
	}, 120_000);
});
