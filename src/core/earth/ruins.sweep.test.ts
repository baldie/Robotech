// Standing ruins across 24 seeds (#3405): every seed places all five kinds
// from the edge of the middle outwards, blocking no street, door, truck,
// garage, Flower or barricade.
import { describe, expect, it } from 'vitest';
import { checkRuins } from './ruins.checks';

const SEEDS = Array.from({ length: 24 }, (_, i) => i + 1);

describe('standing ruins across seeds (#3405)', () => {
	it.each(SEEDS)('places all five kinds cleanly with nothing blocked (seed %i)', (seed) => {
		expect(checkRuins(seed)).toEqual([]);
	});
});
