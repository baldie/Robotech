// The Cyclone's armour folded on its way over every house of many towns (#3299): armourJump.test.ts is the sample, and armourJump.*.sweep.test.ts the many, side by side (#3815).
import { describe, it } from 'vitest';
import { checkFolds, openingOf } from './armourJump.checks';

describe('folded anywhere on the way, it is somewhere sane (#3299)', () => {
	for (const seed of [2, 5, 11])
		it(`seed ${seed}`, () => checkFolds(seed, () => true, [5, 30, 55, 80, 105]), 300_000);
	it(
		'seed 5, at four moments more',
		() => checkFolds(5, (b, i) => i < 6 || !!openingOf(b), [10, 45, 80, 110]),
		60_000
	);
});
