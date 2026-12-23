// The slower cases of levels.test.ts, moved out of the edit loop (#2713).
import { describe, expect, it } from 'vitest';
import { cityLayout } from './layout';
import { CLEARANCE, levelsOf } from './levels';
import { SEEDS, cities } from './levels.checks';

describe('macrossCity with levels (#297)', () => {
	it('spans more streets than the flat city, every footbridge at #243’s clearance', () => {
		let more = 0;
		for (const c of cities) {
			const plain = cityLayout(c.seed);
			if (c.bridges.length + levelsOf(c).overpasses.length > plain.bridges.length) more++;
			for (const b of c.bridges) expect(b.y - 1.2).toBeGreaterThanOrEqual(CLEARANCE);
		}
		expect(more).toBeGreaterThanOrEqual(SEEDS.length - 1);
	});
});
