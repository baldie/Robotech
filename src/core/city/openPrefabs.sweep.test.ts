import { describe, expect, it } from 'vitest';
import { createInteriors } from './interior';
import { OPEN_PREFAB_IDS } from './kits';
import { checkOpenPrefabs, newOpenTally } from './openPrefabs.checks';
import { cityLayout } from './simCity';

// The walk-in prefabs (#1381) over many cities, every office use on every floor:
// the sample in openPrefabs.test, every seed here (#472).
const SEEDS = Array.from({ length: 30 }, (_, i) => i + 1);

describe('the walk-in prefabs, every seed (#1381)', () => {
	const kinds = new Set<string>();
	for (const seed of SEEDS)
		it(`seed ${seed}: a floor for every storey, doors on the model's doorways, every door reaching the stair`, () => {
			const city = cityLayout('?prefabdoors=open', seed);
			const interiors = createInteriors(city, 16);
			const bad: string[] = [];
			const tally = newOpenTally();
			checkOpenPrefabs(city, (id) => interiors.interiorFor(id), bad, tally);
			expect(bad).toEqual([]);
			for (const k of tally.kinds) kinds.add(k);
		});
	it('met every walk-in kind', () => {
		expect([...kinds].sort()).toEqual([...OPEN_PREFAB_IDS].sort());
	});
});
