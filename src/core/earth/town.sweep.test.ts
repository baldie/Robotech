import { describe, it } from 'vitest';
import { checkTown } from './town.checks';

describe('the Earth town, many seeds (#2889)', () => {
	it.each([0, 1, 2, 3])(
		'is small, low, spread out and open, whatever the seed (part %i)',
		(part) => {
			for (let seed = 100 + part; seed < 260; seed += 4) checkTown(seed);
		}
	);
});
