// Every check of levels.test.ts on sixteen cities, and its slowest case (#2713).
import { describe, expect, it } from 'vitest';
import { cityLayout } from './layout';
import { CLEARANCE, levelsOf, macrossCity } from './levels';
import { levelsChecks } from './levels.checks';

const SEEDS = Array.from({ length: 16 }, (_, i) => i);
const cities = SEEDS.map((seed) => macrossCity(seed));

describe('macrossCity with levels (#297)', () => {
	levelsChecks(cities);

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
