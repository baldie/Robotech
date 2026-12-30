import { describe } from 'vitest';
import { plantersClear } from './planters.checks';

// The other cities behind planters.test.ts (#472): 21 is the tightest of the first sixty, 8 had a bench buried in a planter (#3778).
describe('the planters (#3549, #3778)', () => {
	plantersClear([2, 7, 8, 10, 20, 21, 43]);
});
