// The slower cases of rules.test.ts, moved out of the edit loop (#2713).
import { describe, expect, it } from 'vitest';
import { placeSupplies } from './supplies';
import { cities, name, open, runs, intersections, SPREAD } from './rules.checks';

describe('#439 rule 5: supplies spread evenly', () => {
	it('leaves no intersection far from a top-up of any kind', () => {
		for (const c of cities)
			for (const run of runs) {
				const list = placeSupplies(c, open, run);
				for (const p of intersections(c)) {
					const near = (l: typeof list) =>
						Math.min(...l.map((s) => Math.hypot(s.x - p.x, s.z - p.z)));
					expect(near(list), `${name(c)} run ${run}`).toBeLessThan(SPREAD.anyWithin);
				}
			}
	});
});
