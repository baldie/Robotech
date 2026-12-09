import { describe } from 'vitest';
import { lampChecks } from './lamps.checks';

// Every seed and power mode (#472): the sweep behind lamps.test.ts's seed 29.
// Slow, so not in ci:fast; `npm test`, `npm run ci` and CI's `ci` job run it.
describe('street lamps as instances, every seed (#386)', () => {
	lampChecks({
		seeds: [29, 27, 11, 5],
		budgets: [
			[29, false],
			[29, true],
			[11, false],
			[11, true]
		]
	});
});
