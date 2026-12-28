import { describe, it } from 'vitest';
import { checkLand } from './land.checks';

describe('the land round the Earth town, many seeds (#2891)', () => {
	it.each([0, 1, 2, 3])(
		'gives less cover ring by ring, clear of the town (part %i)',
		(part) => {
			for (let seed = 100 + part; seed < 260; seed += 4) checkLand(seed);
		},
		120_000
	);
});
