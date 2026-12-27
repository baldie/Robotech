// The Cyclone's armour jumping onto every house of many towns (#3299): armourJump.test.ts is the sample.
import { describe, expect, it } from 'vitest';
import { checkFolds, checkRoofs } from './armourJump.checks';

describe('up onto every roof there is (#3299)', () => {
	const seen = new Set<string>();
	for (const seed of [1, 2, 3, 7, 11, 19])
		it(`seed ${seed}`, () => {
			for (const kind of checkRoofs(seed).keys()) seen.add(kind);
		}, 180_000);
	it('has met every height with every kind of roof', () => {
		for (const kind of ['1 flat', '1 parapet'].concat(
			[2, 3].flatMap((n) => ['flat', 'parapet', 'slanted'].map((k) => `${n} ${k}`))
		))
			expect([...seen], kind).toContain(kind);
	});
});

describe('folded anywhere on the way, it is somewhere sane (#3299)', () => {
	for (const seed of [2, 5, 11])
		it(`seed ${seed}`, () => checkFolds(seed, 25, [5, 20, 40, 55, 70, 85, 100, 115]), 180_000);
});
