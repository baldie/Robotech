import { describe } from 'vitest';
import { wedgeSeamChecks } from './seams.checks';

// Every slanted-roof building of several cities (#745): the sweep behind
// seams.test.ts's one wedge (#472). Under a vault (#714) a floor's walls are
// capped, and a wall butting on another's face met its top at a T-junction.
// Slow, so not in ci:fast; `npm test`, `npm run ci` and CI's `ci` job run it.
describe('inside a building, seams, every wedge (#745)', () => {
	wedgeSeamChecks([0, 1, 2, 3, 5, 7, 11, 27, 29]);
});
