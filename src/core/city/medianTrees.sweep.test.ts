import { describe } from 'vitest';
import { gantryTreeChecks, medianTreeChecks } from './medianTrees.checks';

// The other cities behind medianTrees.test.ts (#472, #2713).
describe('the median trees (#1715)', () => {
	medianTreeChecks([2, 3, 7]);
});

describe('the boulevard trees and the signal gantries (#3316)', () => {
	gantryTreeChecks([2, 4, 6, 10]);
});
