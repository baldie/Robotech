// Every house of a few towns gone over by a Soldier (#3424): soldierIndoors.test.ts takes one of each kind.
import { describe, expect, it } from 'vitest';
import { isRuinId } from './ruinPlans';
import { openTown, porchOf, searchOf } from './soldierIndoors.checks';

const houseIds = (town: ReturnType<typeof openTown>) =>
	town.layout.buildings.flatMap((b, id) => (b.prefab && isRuinId(b.prefab.id) ? [] : [id]));

describe('the Invid Soldier indoors (#3424)', () => {
	it.each([1, 9, 12, 42])(
		'searches every house of town %i, and comes out',
		(seed) => {
			const town = openTown(seed);
			expect(houseIds(town).flatMap((id) => searchOf(town, id))).toEqual([]);
		},
		120_000
	);

	const PARTS = 3;
	it.each(
		(
			[
				[1, [20, 70]],
				[5, [0, 5, 40]],
				[9, [20, 70]],
				[12, [20, 70]],
				[42, [20, 70]]
			] as const
		).flatMap(([seed, moves]) =>
			Array.from({ length: PARTS }, (_, part) => [seed, part, moves] as const)
		)
	)(
		'never cuts through a wall from a porch of town %i (part %i)',
		(seed, part, moves) => {
			const town = openTown(seed);
			// Every third house: the town has over twice as many as it had (#3815).
			const houses = houseIds(town).filter((_, k) => k % PARTS === part);
			const all = houses.flatMap((id) =>
				[false, true].flatMap((out) => moves.flatMap((ticks) => porchOf(town, id, out, ticks)))
			);
			expect(all).toEqual([]);
		},
		120_000
	);
});
