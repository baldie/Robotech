// Everywhere a cell may lie, over many towns (#3317): a run lays more as it goes
// on, so every spot counts and not only the first five. cells.test.ts has the sample.
import { expect, it } from 'vitest';
import { buildCityRules } from '../net/cityRules';
import { code } from '../players/stepWorld.checks';
import { hiddenIn } from './cells.checks';
import { dataOf, townOf } from './scout.checks';

it('no cell in any town may lie inside a crate, and there is still room for them (#3317)', () => {
	const hidden: string[] = [];
	for (let k = 0; k < 80; k++) {
		const seed = 1 + k * 7919;
		const { sim } = townOf(seed);
		const { spots } = buildCityRules(dataOf(seed), code, { sim }).cells!;
		expect(spots.length, `seed ${seed}`).toBeGreaterThan(30);
		for (const s of spots)
			for (const item of hiddenIn(sim.world, s))
				hidden.push(`seed ${seed}: ${s.x}, ${s.z} in ${item}`);
	}
	expect(hidden).toEqual([]);
}, 120_000);
