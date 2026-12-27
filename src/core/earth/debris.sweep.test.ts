import { describe, it } from 'vitest';
import { checkBarricades } from './debris.checks';

describe('barricades in the Earth town, many seeds (#3270)', () => {
	it.each([0, 1, 2, 3])(
		'all can be ridden round (part %i)',
		(part) => {
			for (let seed = 100 + part; seed < 180; seed += 4) checkBarricades(seed);
		},
		120_000
	);
});
