// Every place scrap can be, over many towns (#3438): scrap.test.ts has a few houses of a few.
import { describe, expect, it } from 'vitest';
import { checkScrap } from './scrap.checks';

describe('where scrap can be, seed by seed (#3438)', () => {
	it.each([1, 2, 3, 5, 8, 13, 21, 34])(
		'town %i has every kind, all of it in reach on foot',
		(seed) => expect(checkScrap(seed)).toEqual([]),
		120_000
	);
});
