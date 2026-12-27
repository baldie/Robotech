// For medianTrees.test.ts (two cities) and medianTrees.sweep.test.ts (three more).
import { expect, it } from 'vitest';
import { gantryBoxes } from '../world/structure';
import { postBoxes } from './biome';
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

/**
 * No tree grows through a signal gantry's post (#3316): the middle ones stand on
 * the median's own line, the outer ones on the sidewalks among the kerbs' trees.
 * Trunk and post by the boxes that stop a mover.
 */
export function gantryTreeChecks(seeds: readonly number[]) {
	for (const seed of seeds) {
		it(`stand clear of the signal gantries' posts, seed ${seed}`, () => {
			const layout = cityLayout('', seed);
			const posts = gantryBoxes(layout).filter((g) => g.box.center.y - g.box.half.y === 0);
			expect(posts.length).toBe(layout.gantries.length * 3);
			const trees = dressCity(layout, { lowPower: false }).filter((p) => isTreeItem(p.item));
			const through = postBoxes(trees)
				.filter((t) =>
					posts.some(({ box: g }) =>
						(['x', 'y', 'z'] as const).every(
							(k) => Math.abs(t.center[k] - g.center[k]) < t.half[k] + g.half[k]
						)
					)
				)
				.map((t) => `${t.center.x.toFixed(2)}, ${t.center.z.toFixed(2)}`);
			expect(through, 'trees through a gantry post, by x, z').toEqual([]);
		});
	}
}
