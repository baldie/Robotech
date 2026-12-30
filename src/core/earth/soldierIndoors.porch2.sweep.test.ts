// A Soldier on every porch of a few towns (#3424): 9, 12 and 42, the others in the file beside it, so CI's jobs share them (#4032).
import { describe, expect, it } from 'vitest';
import { porchCases, porchesOf } from './soldierIndoors.checks';

describe('the Invid Soldier indoors (#3424)', () => {
	it.each(
		porchCases([
			[9, [20, 70]],
			[12, [20, 70]],
			[42, [20, 70]]
		])
	)(
		'never cuts through a wall from a porch of town %i (part %i)',
		(seed, part, moves) => expect(porchesOf(seed, part, moves)).toEqual([]),
		120_000
	);
});
