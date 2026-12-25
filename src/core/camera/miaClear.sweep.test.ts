import { describe, it } from 'vitest';
import { checkSwings, miaCity } from './miaClear.checks';

// Hundreds of kills in each of several cities, every form (#3090); miaClear.test holds the sample.
describe('the MIA swing never enters a building, over whole cities (#3090)', () => {
	for (const seed of [1, 2, 5, 9])
		it(`city ${seed}`, () => void checkSwings(miaCity(seed), 300, seed), 120_000);
});
