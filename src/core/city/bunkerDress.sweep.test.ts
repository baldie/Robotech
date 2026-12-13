import { describe, it } from 'vitest';
import { bunkerCity } from '../depot/bunker.checks';
import { checkBunkerDress } from './bunkerDress.checks';

/** The exhaustive case behind bunkerDress.test.ts's sample (#472): every bunker of the first 40 cities (#1214). */
describe("every depot bunker's room is dressed, in budget and out of the way (#1214)", () => {
	for (let seed = 1; seed <= 40; seed++)
		it(`city ${seed}`, () => {
			checkBunkerDress(bunkerCity(seed));
		});
});
