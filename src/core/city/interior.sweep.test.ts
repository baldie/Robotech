import { describe } from 'vitest';
import { interiorChecks } from './interior.checks';
import { cityLayout } from './city.fixtures';

// Every building of city 1 (#472): the exhaustive sweep behind interior.test.ts's
// sample. Slow, so not in ci:fast; `npm test`, `npm run ci` and CI's `ci` job run it.
const city = cityLayout(1);

describe('interiorFor, every building of the city', () => {
	interiorChecks({
		city,
		ids: city.buildings.map((_, id) => id),
		other: cityLayout(2),
		squareFloors: (id) => id % 20 === 0,
		minProbes: 10_000
	});
});
