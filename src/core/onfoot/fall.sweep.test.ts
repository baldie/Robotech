import { describe } from 'vitest';
import { macrossCity } from '../city/levels';
import { fallChecks } from './fall.checks';

// Every building of city 1 (#1127, #472): every part's top, off all four
// sides, against fall.test.ts's seeded sample of one side each.
const city = macrossCity(1, { hull: false });
describe('stepping off any of the city’s roofs and ledges (#1127)', () => {
	fallChecks({
		city,
		ids: city.buildings.map((_, id) => id),
		parts: 'all',
		sides: () => [0, 1, 2, 3],
		timeout: 180_000
	});
});
