// Every heap of rubble round the Earth town, from eight sides, at every pace the
// Cyclone has (#3827). A sample of them is in rubbleRamp.test.
import { describe, expect, it } from 'vitest';
import { HEAPS, ridden, rough, ways } from './rubbleRamp.checks';

describe('every heap of rubble under the Cyclone (#3827)', () => {
	for (const speed of [3, 6, 9, 12, 16, 24, 34, 50])
		it(`is ridden over at ${speed} m/s`, () => {
			expect(HEAPS.length).toBeGreaterThan(20);
			expect(rough(HEAPS, 8, speed)).toEqual([]);
		});

	it('keeps its wheels down at low speed', () => {
		for (const m of HEAPS)
			for (const way of ways(8)) {
				const r = ridden(m, way, 6);
				expect(r.air, r.it).toBe(0);
				expect(r.jolt, r.it).toBeLessThan(1.8);
			}
	});
});
