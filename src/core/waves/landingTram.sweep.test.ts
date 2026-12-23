// The other cities behind landingTram.test.ts (#2060, #2713).
import { describe } from 'vitest';
import { beamChecks } from './landingTram.checks';

describe('raid touchdown and the tram beam (#2060)', () => {
	beamChecks([2, 3]);
});
