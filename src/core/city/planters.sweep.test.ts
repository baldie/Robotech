import { describe } from 'vitest';
import { plantersClear } from './planters.checks';

// The other cities behind planters.test.ts (#472): 21 is the tightest of the first sixty.
describe('the planters (#3549)', () => {
	plantersClear([2, 3, 7, 10, 20, 21, 43]);
});
