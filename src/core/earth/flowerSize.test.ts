// Flowers of Life are bigger the nearer the hive (#4520): what is laid, by how far off it is.
import { expect, it } from 'vitest';
import { FLOWER_SIZE, flowerSize } from './flowerSize';
import { fromHive } from './hive';
import { townLayout } from './town';

it('grows by the way in to the hive, and leaves the town’s own as they were', () => {
	for (const seed of [4, 5, 30]) {
		const { flowers, hive } = townLayout(seed, false, true, true, false, true);
		const by = flowers!
			.map((p) => ({ own: p.kind !== 'hive', far: fromHive(hive!, p) }))
			.sort((a, b) => a.far - b.far)
			.map((p) => ({ ...p, size: flowerSize(p.far) }));
		by.slice(1).forEach((p, k) => expect(p.size).toBeLessThanOrEqual(by[k]!.size));
		expect(by[0]!.size).toBeCloseTo(FLOWER_SIZE.most);
		for (const p of by) if (p.own || p.far > FLOWER_SIZE.usual) expect(p.size).toBe(1);
		// A whole run of sizes, not two.
		expect(new Set(by.map((p) => p.size.toFixed(2))).size).toBeGreaterThan(8);
	}
});
