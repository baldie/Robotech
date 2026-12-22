import { describe } from 'vitest';
import { glassCornerChecks } from './glassCorners.checks';
import { macrossCity } from './levels';

// Every building of two cities (#933, #472): the exhaustive sweep behind
// glassCorners.test.ts's sample. Not in ci:fast; `npm test`, `npm run ci` and CI's `ci` job run it.
for (const seed of [1, 7]) {
	const city = macrossCity(seed);
	describe(`glazed corners closed, every building of city ${seed}`, () => {
		glassCornerChecks({ city, ids: city.buildings.map((_, id) => id), insides: () => true });
	});
}
