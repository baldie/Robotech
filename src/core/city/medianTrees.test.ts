import { describe, expect, it } from 'vitest';
import { defaultGrazeTuning } from '../collision/graze';
import { groundSlabs } from './ground';
import { isTreeItem } from './kits';
import { citySim } from './simCity';

/**
 * The boulevard's median trees stand in its planter (#1715): none grows out of
 * the bare road where the avenue crosses, at a piece's joint, or over a
 * tunnel's mouth. The game's own city (as render/city/biome builds it), no switches.
 */
describe('the median trees (#1715)', () => {
	for (const seed of [1, 2, 3, 7, 42]) {
		it(`stand in the planter, seed ${seed}`, () => {
			const sim = citySim('', seed, { lowPower: false, graze: defaultGrazeTuning });
			const planter = groundSlabs(sim.layout).filter((g) => g.kind === 'median' && !g.turned);
			for (const s of sim.layout.streets.filter((m) => m.median > 0)) {
				const trees = sim.dressing.filter(
					(p) => isTreeItem(p.item) && p.y < 1 && Math.abs(p.z - s.at) < 0.01
				);
				expect(trees.length).toBeGreaterThan(50);
				const bare = trees
					.filter(
						(t) =>
							!planter.some((g) => t.x > g.x0 + 1 && t.x < g.x1 - 1 && t.z >= g.z0 && t.z <= g.z1)
					)
					.map((t) => Math.round(t.x));
				expect(bare, 'trees off the median planter, by x').toEqual([]);
			}
		});
	}
});
