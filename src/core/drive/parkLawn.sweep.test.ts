// The exhaustive case behind parkLawn.test.ts (#3314, #3324, #472): a car driven
// at every street-level park of three cities, from every side and up every path.
import { describe, expect, it } from 'vitest';
import { city, drivenAtSides, drivenUpPaths, streetParks } from './parkLawn.checks';

describe('a car driven at every park (#3314)', () => {
	it.each([2, 4, 6])(
		'city seed %i: never stands on a lawn, from any side',
		(seed) => {
			const c = city(seed);
			const parks = streetParks(c.layout);
			expect(parks.length).toBeGreaterThan(0);
			expect(drivenAtSides(c, parks)).toBeGreaterThan(parks.length);
		},
		120_000
	);

	it.each([2, 4, 6])(
		'city seed %i: runs up the diagonal paths as if no lawn were fenced',
		(seed) => {
			const c = city(seed);
			const parks = streetParks(c.layout);
			// Nearly every path is clear: eight runs a park.
			expect(drivenUpPaths(c, parks)).toBeGreaterThan(parks.length * 6);
		},
		120_000
	);
});
