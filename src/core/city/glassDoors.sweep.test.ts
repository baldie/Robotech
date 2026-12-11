import { describe } from 'vitest';
import { glassDoorChecks } from './glassDoors.checks';
import { macrossCity } from './levels';

// Every building of several cities (#472, #732): the exhaustive sweep behind
// glass.test.ts's sample. Slow, so not in ci:fast; `npm test`, `npm run ci`
// and CI's `ci` job run it.
describe('no broken pane over a door, every building of four cities', () => {
	glassDoorChecks({
		cases: [1, 2, 7, 16].map((seed) => {
			const city = macrossCity(seed);
			return { city, ids: city.buildings.map((_, id) => id) };
		}),
		minGlazedDoors: 40
	});
});
