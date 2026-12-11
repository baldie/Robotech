import { describe, it, expect } from 'vitest';
import { checkSpareRunways } from './runway.checks';

describe('every seed: the spare comes up with a clear takeoff (#792)', () => {
	for (let seed = 1; seed <= 40; seed++)
		it(`seed ${seed}`, () => {
			expect(checkSpareRunways(seed, 4)).toBeGreaterThan(0);
		}, 60_000);
});
