import { describe } from 'vitest';
import { breakPropChecks } from './breakProps.checks';
import { macrossCity } from './levels';

// Six cities (#472): the sweep behind breakProps.test.ts's one. Slow, so not in
// ci:fast; `npm test`, `npm run ci` and CI's `ci` job run it.
describe('the street’s heaps break, six cities (#1210)', () => {
	breakPropChecks(
		[1, 2, 5, 9, 16, 29].map((seed) => macrossCity(seed)),
		3
	);
});
