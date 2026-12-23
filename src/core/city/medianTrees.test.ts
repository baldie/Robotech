import { describe } from 'vitest';
import { medianTreeChecks } from './medianTrees.checks';

// Two cities here, three more in medianTrees.sweep.test.ts (#472).
describe('the median trees (#1715)', () => {
	medianTreeChecks([1, 42]);
});
