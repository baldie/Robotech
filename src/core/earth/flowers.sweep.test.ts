// Every patch of forty more towns (#3227); flowers.test.ts has the few.
import { describe, it } from 'vitest';
import { checkFlowers } from './flowers.checks';

const SEEDS = Array.from({ length: 40 }, (_, k) => 200 + k);

describe('the Flowers of Life, over many towns (#3227)', () => {
	it.each([0, 10, 20, 30])(
		'stand clear, spread out, in nobody’s way and in reach (ten from %i)',
		(from) => {
			for (const seed of SEEDS.slice(from, from + 10)) checkFlowers(seed);
		},
		60_000
	);
});
