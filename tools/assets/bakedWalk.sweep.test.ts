import { describe, expect, it } from 'vitest';
import { PREFAB_IDS } from '../../src/core/city/kits';
import { checkFloors, checkRamps, checkWalls, prefabIn } from './bakedWalk.checks';

// The pre-built buildings walked as drawn (#1525) in more cities, each kind turned
// every way it stands in them. The sample is bakedWalk.test.ts.
describe('pre-built buildings are walked as drawn: more cities (#1525)', () => {
	for (const seed of [1, 3, 7])
		it(`seed ${seed}: its ramps, walls, decks and floors`, async () => {
			const bad: string[] = [];
			for (const kind of PREFAB_IDS) {
				const w = await prefabIn(seed, kind);
				checkRamps(w, bad);
				checkWalls(w, bad);
				checkFloors(w, bad);
			}
			expect(bad).toEqual([]);
		}, 120_000);
});
