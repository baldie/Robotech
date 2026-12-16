import { describe, expect, it } from 'vitest';
import { PREFAB_IDS } from '../../src/core/city/kits';
import { checkBakedFit, laidFacing } from './bakedCollision.checks';
import { prefabIn } from './bakedWalk.checks';

// Every pre-built building's collision held to its drawn model (#1525): every
// kind facing each of the four ways, and as seeds 1, 3 and 7 stand them. The
// sample is bakedCollision.test.ts.
describe('pre-built buildings: collision matches the drawn model, every kind every way (#1525)', () => {
	for (const kind of PREFAB_IDS)
		it(
			kind,
			async () => {
				const bad: string[] = [];
				for (const side of ['z1', 'x1', 'z0', 'x0'] as const)
					await checkBakedFit(laidFacing(kind, side), bad);
				for (const seed of [1, 3, 7]) await checkBakedFit((await prefabIn(seed, kind)).b, bad);
				expect(bad).toEqual([]);
			},
			120_000
		);
});
