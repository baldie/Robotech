import { describe } from 'vitest';
import { slantRoofChecks } from './slantRoof.checks';

// Every slanted roof of several cities (#714): the sweep behind slantRoof.test.ts's
// every third of two (#472). Slow, so not in ci:fast; `npm test`, `npm run ci`
// and CI's `ci` job run it.
describe('slanted roofs, built honestly, every wedge (#714)', () => {
	slantRoofChecks([0, 1, 2, 3, 5, 7, 11, 27, 29], 1);
});
