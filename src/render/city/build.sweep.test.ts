import { describe } from 'vitest';
import { budgetChecks } from './build.checks';

// The three heaviest cities of seeds 0-39 (#297): the sweep behind build.test.ts's
// seed 29 (#472). Slow, so not in ci:fast; `npm test`, `npm run ci` and CI's
// `ci` job run it.
describe('buildCity, the heaviest seeds', () => {
	budgetChecks([29, 27, 11]);
});
