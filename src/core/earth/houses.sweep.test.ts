import { expect, it } from 'vitest';
import { checkHouses } from './houses.checks';

it.each(Array.from({ length: 16 }, (_, i) => i * 7 + 2))(
	'every house of a town is a home you can walk through (#2892, seed %i)',
	(seed) => expect(checkHouses(seed)).toEqual([])
);
