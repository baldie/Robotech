import { describe } from 'vitest';
import { slantShotsChecks } from './slantShots.checks';

// Every slanted roof of several cities (#793): the sweep behind slantShots.test.ts's
// every third of two (#472). Slow, so not in ci:fast; `npm test`, `npm run ci`
// and CI's `ci` job run it.
describe('the air over a slanted roof is air, every wedge (#793)', () => {
	slantShotsChecks([0, 1, 2, 3, 5, 7, 11, 27, 29], 1);
});
