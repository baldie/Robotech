import { describe } from 'vitest';
import { groundOpeningChecks } from './groundOpenings.checks';

// A sample (#472): two seeds' first two bunkers and both mouths. groundOpenings.sweep.test runs every one of forty.
describe('where the street opens to below it (#1306)', () => {
	groundOpeningChecks([1, 7], { limit: 2 });
});
