import { describe } from 'vitest';
import { deadEndChecks, narrowAlleyChecks } from './deadEnds.checks';
import { macrossCity } from './levels';
import { cityLayout } from './layout';
import { cityLayout as gameCity } from './simCity';

// Every building of several cities (#472): the exhaustive sweep behind
// deadEnds.test.ts's sample. Slow, so not in ci:fast; `npm test`, `npm run ci`
// and CI's `ci` job run it.
for (const seed of [1, 7, 31, 2026]) {
	const city = macrossCity(seed, { hull: true });
	describe(`no dead ends, every building of city ${seed}`, () => {
		deadEndChecks({ city, inside: city.buildings.map((_, id) => id) });
	});
}
describe('no dead ends, every building of the plain grid', () => {
	const city = cityLayout(1);
	deadEndChecks({ city, inside: city.buildings.map((_, id) => id) });
});
// The game's own city (#1706): the walk-in prefabs (#1381) and all simCity adds.
for (const seed of [1, 2, 3, 5, 7]) {
	const city = gameCity('', seed);
	describe(`no dead ends, every building of the game's city ${seed}`, () => {
		deadEndChecks({ city, inside: city.buildings.map((_, id) => id) });
	});
}
// Cities with a building between alleys too narrow for the usual back door (#3315).
for (const seed of [109, 125, 237, 274]) {
	describe(`no dead ends between narrow alleys, the game's city ${seed}`, () => {
		narrowAlleyChecks(gameCity('', seed));
	});
}
