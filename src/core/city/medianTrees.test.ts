import { describe } from 'vitest';
import { gantryTreeChecks, medianTreeChecks } from './medianTrees.checks';

// Two cities here, three more in medianTrees.sweep.test.ts (#472).
describe('the median trees (#1715)', () => {
	medianTreeChecks([1, 42]);
});

describe('the boulevard trees and the signal gantries (#3316)', () => {
	gantryTreeChecks([1, 42]);
});
