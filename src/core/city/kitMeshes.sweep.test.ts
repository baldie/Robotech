import { beforeAll, describe, it } from 'vitest';
import type { ItemRef } from './kits';
import { allBakedItems, expectPlacersDraw, placerItems, type BakedItem } from './kitMeshes.checks';

// The exhaustive case behind kitMeshes.test.ts (#1332, #472): every placer the
// sample leaves out (the alleys, the checkpoints) and every 10th building's
// inside, on two cities, each placement an item with triangles in its baked
// kit. Not in ci:fast; `npm test`, `npm run ci` and CI's sweep shards run it.
let baked: Map<ItemRef, BakedItem>;
beforeAll(async () => {
	baked = await allBakedItems();
});

describe('every item every placer emits has a mesh (#1332)', () => {
	for (const seed of [5, 11])
		it(`seed ${seed}`, () => {
			expectPlacersDraw(baked, placerItems(seed, { every: 10, whole: true }));
		}, 300_000);
});
