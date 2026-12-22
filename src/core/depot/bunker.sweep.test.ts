import { describe, it } from 'vitest';
import { bunkerCity, checkBunkers } from './bunker.checks';

/** The exhaustive case behind bunker.test.ts's sample (#472): every depot of the first 40 cities (#1074). */
describe('every depot is a bunker the pilot walks into (#1074)', () => {
	for (let seed = 1; seed <= 40; seed++)
		it(`city ${seed}`, () => {
			checkBunkers(bunkerCity(seed));
		});
});
