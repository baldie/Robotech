// Every house of a few towns worked out by the tick (#3569), the slowest of 48 towns' among them: soldierMaps.test.ts takes a few.
import { describe, expect, it } from 'vitest';
import { isRuinId } from './ruinPlans';
import { coldTown, studied } from './soldierMaps.checks';

/** The most of a map in one tick. Only a house of one bare room, which is quick, comes near it: soldierMaps.test.ts holds the others to a tenth. */
const SHARE = 1 / 5;

describe("every house's map, a little a tick (#3569)", () => {
	it.each([1, 5, 6, 12, 23, 31, 35, 42])(
		'is done in its ticks, no one of them much of it, in town %i',
		(seed) => {
			const bad: string[] = [];
			const towns = [coldTown(seed), coldTown(seed)] as const;
			for (const [id, b] of towns[0].layout.buildings.entries()) {
				if (b.prefab && isRuinId(b.prefab.id)) continue;
				for (const [name, town, wrecked] of [
					['whole', towns[0], false],
					['wrecked after', towns[0], true],
					['wrecked from the first', towns[1], true]
				] as const) {
					const { share, left } = studied(town, id, wrecked);
					if (share > SHARE) bad.push(`house ${id}, ${name}: ${share.toFixed(2)} in one tick`);
					if (left > 10) bad.push(`house ${id}, ${name}: ${left} left at the end`);
				}
			}
			expect(bad).toEqual([]);
		},
		60_000
	);
});
