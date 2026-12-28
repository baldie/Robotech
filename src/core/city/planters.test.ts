import { describe } from 'vitest';
import { plantersClear } from './planters.checks';

// Two cities here, more in planters.sweep.test.ts (#472).
describe('the planters (#3549)', () => {
	plantersClear([1, 5]);
});
