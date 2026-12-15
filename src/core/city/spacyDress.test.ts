import { describe, expect, it } from 'vitest';
import { itemTriangles } from './kits';
import { cityLayout } from './simCity';
import { spacySolids, type SpacyHangar } from './spacyHangar';
import { SPACY_DRESS, spacyDress } from './spacyDress';

// The hangar hall's walls dressed (#1489): pipes, conduits, cable runs, junction
// boxes, vents and wall lamps along every inside wall, at several heights.
// A sample of seeds (#472).
describe("the U.N. Spacy hangar's walls dressed (#1489)", () => {
	for (const seed of [1, 5, 9, 42])
		it(`city ${seed}: every wall carries pieces, spread along it and at several heights, in budget`, () => {
			const h = cityLayout('?unhangar=on', seed).spacyHangar as SpacyHangar;
			expect(h).toBeTruthy();
			const pieces = spacyDress(h);
			for (let wall = 0; wall < 4; wall++) {
				const on = pieces.filter((p) => p.wall === wall);
				expect(on.length, `wall ${wall}`).toBeGreaterThanOrEqual(SPACY_DRESS.leastPerWall);
				// Several heights: floor-level boxes, conduit, lamps, the main pipe, the tray.
				const heights = new Set(on.map((p) => Math.round(p.placement.y - h.floor)));
				expect(heights.size, `wall ${wall} heights`).toBeGreaterThanOrEqual(5);
				// Spread along it: something in each third of the wall.
				for (const third of [0, 1, 2])
					expect(
						on.some((p) => p.s >= (third * p.length) / 3 && p.s <= ((third + 1) * p.length) / 3),
						`wall ${wall} third ${third}`
					).toBe(true);
				// Each kind the issue asks for, on every wall.
				const items = new Set(on.map((p) => p.placement.item));
				for (const kind of ['pipe-l-200', 'pipe-m-200', 'tray', 'wall-lamp', 'panel-vented'])
					expect(items.has(`bunkerdress/${kind}` as never), `wall ${wall} ${kind}`).toBe(true);
				expect(
					['breaker-panel', 'cabinet', 'meter-box'].some((k) =>
						items.has(`bunkerdress/${k}` as never)
					),
					`wall ${wall} junction box`
				).toBe(true);
			}
			const triangles = pieces.reduce((n, p) => n + itemTriangles(p.placement.item), 0);
			expect(triangles).toBeLessThanOrEqual(SPACY_DRESS.budget);
			const phone = spacyDress(h, true).reduce((n, p) => n + itemTriangles(p.placement.item), 0);
			expect(phone).toBeLessThanOrEqual(SPACY_DRESS.lowPowerBudget);
		});

	it('is relief on the walls: inside the hall, under its ceiling, never further off its wall than `deep`', () => {
		const h = cityLayout('?unhangar=on', 5).spacyHangar as SpacyHangar;
		const r = h.hall;
		for (const p of spacyDress(h)) {
			const { x, y, z } = p.placement;
			expect(x).toBeGreaterThanOrEqual(r.x0);
			expect(x).toBeLessThanOrEqual(r.x1);
			expect(z).toBeGreaterThanOrEqual(r.z0);
			expect(z).toBeLessThanOrEqual(r.z1);
			expect(y).toBeGreaterThan(h.floor);
			expect(y).toBeLessThan(h.ceiling);
			const off = Math.min(x - r.x0, r.x1 - x, z - r.z0, r.z1 - z);
			expect(off).toBeLessThanOrEqual(SPACY_DRESS.deep);
		}
		// Nothing of it is solid: the hall's boxes are as they were.
		expect(spacySolids(h).length).toBe(1 + h.destroids.length + h.veritechs.length);
	});

	it('is deterministic: the same hangar, the same pieces', () => {
		const a = cityLayout('?unhangar=on', 9).spacyHangar as SpacyHangar;
		const b = cityLayout('?unhangar=on', 9).spacyHangar as SpacyHangar;
		expect(spacyDress(b)).toEqual(spacyDress(a));
	});
});
