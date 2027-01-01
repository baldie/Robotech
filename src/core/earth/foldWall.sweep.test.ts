// The Cyclone's armour folded against every house of a town, from every side and every way round (#4450): foldWall.test.ts is the sample.
import { describe, expect, it } from 'vitest';
import { checkHouses } from './foldWall.checks';

describe('folded against any house, it never jumps and ends in no wall (#4450)', () => {
	for (const part of [0, 1, 2, 3])
		it(`seed 5, part ${part + 1} of 4`, () => {
			expect(checkHouses(5, (i) => i % 4 === part)).toBeGreaterThan(100);
		}, 120_000);
});
