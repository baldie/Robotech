import { describe, it } from 'vitest';
import { bunkerCity } from '../depot/bunker.checks';
import { checkFootClip } from './footClip.checks';

/** The exhaustive case behind footClip.test.ts's sample (#472): every depot of the first 40 cities, a finer grid. */
describe('the shoulder camera stays in every bunker room (#1152)', () => {
	for (let seed = 1; seed <= 40; seed++)
		it(`city ${seed}`, () => {
			checkFootClip(bunkerCity(seed), 1.5);
		});
});
