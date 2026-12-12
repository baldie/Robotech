import { describe } from 'vitest';
import { evacuationWallChecks } from './evacuationWalls.checks';
import { macrossCity } from './levels';

// Several cities at both powers (#472, #950): the exhaustive sweep behind
// evacuationWalls.test.ts's sample. Slow, so not in ci:fast; `npm test`,
// `npm run ci` and CI's `ci` job run it.
describe('the evacuation’s things stay off the shopfronts, every thing of six cities', () => {
	evacuationWallChecks({
		cities: [1, 2, 7, 9, 16, 29].map((seed) => macrossCity(seed)),
		minThings: 150
	});
});
