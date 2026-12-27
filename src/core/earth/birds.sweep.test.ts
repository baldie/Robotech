// Every seed's perches (#3239); birds.test.ts holds a few to the same checks.
import { describe, it } from 'vitest';
import { checkPerches } from './birds.checks';

describe('where the birds sit, over many towns (#3239)', () => {
	it('is on what stands there, spread out, the first by the start', () => {
		for (let seed = 1; seed <= 24; seed++) checkPerches(seed);
	});
});
