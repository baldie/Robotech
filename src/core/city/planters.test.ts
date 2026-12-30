import { describe } from 'vitest';
import { plantersClear } from './planters.checks';

// Three cities here (1 has a tree, 3 has a bench and a tree, 5 is the visual seed); more in planters.sweep.test.ts (#472).
describe('the planters (#3549, #3778)', () => {
	plantersClear([1, 3, 5]);
});
