import { describe } from 'vitest';
import { evacuationGoodsChecks } from './evacuationGoods.checks';
import { macrossCity } from './levels';

// Several cities at both powers, with and without the shops' things (#472,
// #1212): the exhaustive sweep behind evacuationGoods.test.ts's sample. Slow,
// so not in ci:fast; `npm test`, `npm run ci` and CI's `ci` job run it.
describe('what the shops left in the evacuation, six cities', () => {
	evacuationGoodsChecks({
		cities: [1, 2, 7, 9, 16, 29].map((seed) => macrossCity(seed)),
		minGoods: 120
	});
});
