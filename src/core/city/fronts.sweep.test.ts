import { describe } from 'vitest';
import { frontChecks } from './fronts.checks';
import { macrossCity } from './levels';

// Six cities (#472): the sweep behind fronts.test.ts's one. Slow, so not in
// ci:fast; `npm test`, `npm run ci` and CI's `ci` job run it.
describe('street furniture faces its side, six cities (#1155)', () => {
	frontChecks({
		cities: [1, 2, 7, 9, 16, 29].map((seed) => macrossCity(seed)),
		min: { street: 150, walk: 40, lamp: 800 }
	});
});
