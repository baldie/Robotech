import { describe } from 'vitest';
import { medianTreeChecks } from './medianTrees.checks';

// The other cities behind medianTrees.test.ts (#472, #2713).
describe('the median trees (#1715)', () => {
	medianTreeChecks([2, 3, 7]);
});
