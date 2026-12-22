import { describe, it } from 'vitest';
import { checkHoldJoin } from './holdJoin.checks';
import { macrossCity } from './levels';

/** The exhaustive case behind holdJoin.test.ts's sample (#472): the first 30 cities (#1217). */
describe("every city's hold join is in budget and out of the way (#1217)", () => {
	for (let seed = 1; seed <= 30; seed++)
		it(`city ${seed}`, () => {
			checkHoldJoin(macrossCity(seed));
		});
});
