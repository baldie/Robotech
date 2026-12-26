import { describe, it } from 'vitest';
import { checkFlowers } from './flowers.checks';

describe('the Flowers of Life, many seeds (#3227)', () => {
	it.each([0, 1, 2, 3])(
		'stand clear, spread out, in nobody’s way and in reach (part %i)',
		(part) => {
			for (let seed = 100 + part; seed < 140; seed += 4) checkFlowers(seed);
		},
		60_000
	);
});
