// For medianTrees.test.ts (two cities) and medianTrees.sweep.test.ts (three more).
import { expect, it } from 'vitest';
import { dressCity } from './dressing';
import { groundSlabs } from './ground';
import { isTreeItem } from './kits';
import { cityLayout } from './simCity';

/**
 * The boulevard's median trees stand in its planter (#1715): none grows out of
 * the bare road where the avenue crosses, at a piece's joint, or over a
 * tunnel's mouth. The game's own city (as render/city/biome builds it), no switches.
 */
export function medianTreeChecks(seeds: readonly number[]) {
	for (const seed of seeds) {
		it(`stand in the planter, seed ${seed}`, () => {
			// As citySim lays them out, without the world it builds round them (#2713).
			const layout = cityLayout('', seed);
			const dressing = dressCity(layout, { lowPower: false });
			const planter = groundSlabs(layout).filter((g) => g.kind === 'median' && !g.turned);
			for (const s of layout.streets.filter((m) => m.median > 0)) {
				const trees = dressing.filter(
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
}
