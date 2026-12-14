import { beforeAll, describe, expect, it } from 'vitest';
import { TOWER_IDS, type TowerId } from '../../src/core/city/kits';
import { PREFABS } from '../../src/core/city/prefabs';
import { bandSolid, boxInside, gridFor, type Triangles } from './section';
import { towerTriangles } from './towerSolid';
import { BOXES_PER_BAND, TOWER_BANDS } from './tower-parts';

// The landmark towers' part lists (#1294) held to their baked models: every
// part's stand-in (the part set in by the prefab's inset, render/city/build
// prefabStandIn) lies inside what the model is solid in through the part's
// whole band, so it never shows through the model's skin; and the parts cover
// most of that solid, so collision and sight follow the tower's shape.
// Re-derive with `npx tsx tools/assets/tower-parts.ts` after a re-bake.

let models: Map<TowerId, Triangles>;
beforeAll(async () => {
	models = await towerTriangles();
});

describe('the landmark towers’ parts (#1294)', () => {
	for (const id of TOWER_IDS)
		it(`${id}: each part's stand-in lies inside the model, band by band, and the parts fill it`, () => {
			const tris = models.get(id)!;
			const g = gridFor(tris);
			const p = PREFABS[id];
			const cuts = TOWER_BANDS[id];
			for (let k = 0; k < cuts.length - 1; k++) {
				const y0 = cuts[k]!,
					y1 = cuts[k + 1]!;
				const band = p.parts.filter((q) => q.y0 === y0 && q.y1 === y1);
				expect(band.length, `${id} ${y0}-${y1}`).toBeGreaterThan(0);
				expect(band.length).toBeLessThanOrEqual(BOXES_PER_BAND);
				const solid = bandSolid(tris, y0, y1, g);
				for (const q of band) {
					const s = p.inset;
					const stand = { x0: q.x0 + s, x1: q.x1 - s, z0: q.z0 + s, z1: q.z1 - s };
					expect(boxInside(solid, g, stand), `${id} ${y0}-${y1} ${JSON.stringify(q)}`).toBe(true);
				}
				// Most of the band's solid is in its parts: three boxes in a turned square or a circle hold 70% or more.
				let all = 0,
					held = 0;
				for (let j = 0; j < g.nz; j++)
					for (let i = 0; i < g.nx; i++) {
						if (!solid[j * g.nx + i]) continue;
						all++;
						const x = g.x0 + (i + 0.5) * g.cell,
							z = g.z0 + (j + 0.5) * g.cell;
						if (band.some((q) => x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1)) held++;
					}
				expect(held / all, `${id} ${y0}-${y1}`).toBeGreaterThan(0.7);
			}
			// Every part is in one of its bands.
			const inBands = p.parts.filter((q) =>
				cuts.some((c, k) => k < cuts.length - 1 && q.y0 === c && q.y1 === cuts[k + 1])
			);
			expect(inBands.length).toBe(p.parts.length);
		});
});
