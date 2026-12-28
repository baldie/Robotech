// Every house of a few towns gone over by a Soldier (#3424): soldierIndoors.test.ts takes one of each kind.
import { describe, expect, it } from 'vitest';
import { openTown, searchOf } from './soldierIndoors.checks';

describe('the Invid Soldier indoors (#3424)', () => {
	it.each([1, 9, 12, 42])(
		'searches every house of town %i, and comes out',
		(seed) => {
			const town = openTown(seed);
			expect(town.layout.buildings.flatMap((_, id) => searchOf(town, id))).toEqual([]);
		},
		120_000
	);
});
