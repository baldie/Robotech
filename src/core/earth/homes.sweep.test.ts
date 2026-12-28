import { describe, expect, it } from 'vitest';
import { checkHomes } from './homes.checks';

describe("the middle's homes, every town (#2912)", () => {
	it.each(Array.from({ length: 6 }, (_, k) => k * 5))('from seed %i', (from) => {
		for (let seed = from; seed < from + 5; seed++) expect(checkHomes(seed)).toEqual([]);
	});
});
