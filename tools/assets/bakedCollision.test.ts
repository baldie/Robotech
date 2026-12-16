import { describe, expect, it } from 'vitest';
import { checkBakedFit, laidFacing } from './bakedCollision.checks';
import { prefabIn } from './bakedWalk.checks';

// The pre-built buildings' collision matches the model as drawn (#1525, David's A
// on #1506): every exposed face of its parts on the model's surface (or flush
// over a reveal or a sealed opening), every big face of the model on its parts.
// A sample: the bank (sealed, a portico) and the parking garage (open, ramps),
// laid facing one way and as seed 2's city stands them. Every kind every way
// round, and more cities: bakedCollision.sweep.test.ts (#472).
describe('pre-built buildings: collision matches the drawn model (#1525)', () => {
	for (const kind of ['bank', 'parking_garage'] as const)
		it(`${kind}: laid facing x0, and in seed 2's city`, async () => {
			const bad: string[] = [];
			await checkBakedFit(laidFacing(kind, 'x0'), bad);
			await checkBakedFit((await prefabIn(2, kind)).b, bad);
			expect(bad).toEqual([]);
		}, 30_000);
});
