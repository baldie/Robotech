import { describe, it } from 'vitest';
import { checkGarages } from './garage.checks';

describe('the Earth town’s garages, many seeds (#2902)', () => {
	it.each([0, 1, 2, 3])(
		'stand clear, far apart and in reach (part %i)',
		(part) => {
			for (let seed = 100 + part; seed < 140; seed += 4) checkGarages(seed);
		},
		60_000
	);
});
