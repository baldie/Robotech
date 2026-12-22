import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PREFAB_IDS } from '../../src/core/city/kits';
import { checkBakedFit, laidFacing } from './bakedCollision.checks';
import { prefabIn } from './bakedWalk.checks';
import { prefabCollisionFile } from './prefab-collision';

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

// The committed collision is what the bake makes of the committed models (#1525): re-bake
// after re-baking the `prefabs` kit (npm run assets:collision).
describe('pre-built buildings: the committed collision is the bake of the committed models (#1525)', () => {
	it('src/core/city/prefabCollision.ts is what tools/assets/prefab-collision.ts writes', async () => {
		const file = join(__dirname, '../../src/core/city/prefabCollision.ts');
		const made = await prefabCollisionFile();
		expect(made).toBe(readFileSync(file, 'utf8'));
	}, 120_000);
});
