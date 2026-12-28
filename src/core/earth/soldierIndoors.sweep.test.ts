// Every house of a few towns gone over by a Soldier (#3424): soldierIndoors.test.ts takes one of each kind.
import { describe, expect, it } from 'vitest';
import { openTown, porchOf, searchOf } from './soldierIndoors.checks';

describe('the Invid Soldier indoors (#3424)', () => {
	it.each([1, 9, 12, 42])(
		'searches every house of town %i, and comes out',
		(seed) => {
			const town = openTown(seed);
			expect(town.layout.buildings.flatMap((_, id) => searchOf(town, id))).toEqual([]);
		},
		120_000
	);

	it.each([
		[1, [20, 70]],
		[5, [0, 5, 40]],
		[9, [20, 70]],
		[12, [20, 70]],
		[42, [20, 70]]
	] as const)(
		'never cuts through a wall from a porch of town %i',
		(seed, moves) => {
			const town = openTown(seed);
			const all = town.layout.buildings.flatMap((_, id) =>
				[false, true].flatMap((out) => moves.flatMap((ticks) => porchOf(town, id, out, ticks)))
			);
			expect(all).toEqual([]);
		},
		120_000
	);
});
