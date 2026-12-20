import { describe, expect, it } from 'vitest';
import { box, pushOut, raycast, sweep, type Box } from '../collision/proxy';
import { castSurface, fitFace, scorchSurfaces } from '../exhaust/scorch';
import { createHolePool, layHole } from '../gun/holes';
import { cityProxies, partBox } from './biome';
import { cityOf } from './slantShots.checks';
import { collapseBoxes, partBoxes, restoreBoxes, rubbleShape } from './ruin';

/**
 * A 20 x 30 x 20 m chamfered block with 4 m cut off each upright corner:
 * in plan, |x| <= 10, |z| <= 10, and |x| + |z| <= 16.
 */
function chamfered(): Box {
	return {
		...box({ x: 0, y: 15, z: 0 }, { x: 10, y: 15, z: 10 }),
		chamfer: 4
	};
}

describe('chamfered building corners (#2111)', () => {
	it('lets a ray and bullet hole pass through the air outside an angled corner, and lands on the angled face', () => {
		const layout = cityOf(5);
		const chamferBuilding = layout.buildings.find((b) =>
			b.parts.some((p) => p.shape === 'chamfer')
		)!;
		expect(chamferBuilding).toBeDefined();
		const part = chamferBuilding.parts.find((p) => p.shape === 'chamfer')!;
		const cut = part.chamfer ?? 4;
		const b = partBox(part);
		const surfaces = scorchSurfaces([b]);

		// Aim across the (+x, +z) cut corner, 0.5 m inside the square bounding box
		// but well outside the angled wall (|x - cx| + |z - cz| > hx + hz - cut).
		const y = (part.y0 + part.y1) / 2;
		const xInAir = part.x1 - 0.5;
		const zInAir = part.z1 - 0.5;
		const from = { x: xInAir, y, z: part.z1 + 10 };
		const dir = { x: 0, y: 0, z: -1 };
		const toCorner = { x: xInAir, y, z: zInAir };

		// A shot through the cut-off corner air must not hit the building or leave a floating bullet hole.
		expect(raycast([b], from, dir, 12)).toBeNull();
		expect(castSurface(surfaces, from, dir, 12)).toBeNull();
		const pool = createHolePool(16);
		expect(layHole(pool, surfaces, from, toCorner, 0, () => 'concrete')).toBeNull();
		expect(pool.marks).toHaveLength(0);

		// A shot aimed at the middle of the (+x, +z) angled face must hit it with a 45-degree normal.
		const midX = part.x1 - cut / 2;
		const midZ = part.z1 - cut / 2;
		const aimFrom = { x: midX + 10, y, z: midZ + 10 };
		const inv = Math.SQRT1_2;
		const aimDir = { x: -inv, y: 0, z: -inv };
		const hit = castSurface(surfaces, aimFrom, aimDir, 30);
		expect(hit).not.toBeNull();
		expect(hit!.point.x).toBeCloseTo(midX, 6);
		expect(hit!.point.z).toBeCloseTo(midZ, 6);
		expect(hit!.normal.x).toBeCloseTo(inv, 6);
		expect(hit!.normal.y).toBeCloseTo(0, 6);
		expect(hit!.normal.z).toBeCloseTo(inv, 6);

		const hole = layHole(pool, surfaces, aimFrom, { x: midX, y, z: midZ }, 0, () => 'concrete');
		expect(hole).not.toBeNull();
		expect(hole!.nx).toBeCloseTo(inv, 6);
		expect(hole!.nz).toBeCloseTo(inv, 6);
		// Flush on the angled plane: (x - cx) + (z - cz) === hx + hz - cut.
		expect(hole!.x - b.center.x + (hole!.z - b.center.z)).toBeCloseTo(
			b.half.x + b.half.z - cut,
			6
		);
	});

	it('keeps marks on flat walls and angled faces within their actual face bounds', () => {
		const b = chamfered();
		const s = scorchSurfaces([b]);

		// Flat +z wall near the +x chamfer edge (flat wall ends at x = 6, not x = 10).
		const flatHit = castSurface(s, { x: 5.9, y: 15, z: 20 }, { x: 0, y: 0, z: -1 }, 30)!;
		expect(flatHit.axis).toBe(2);
		const flatFit = fitFace({
			hit: flatHit,
			size: 0.55,
			strength: 1,
			along: { x: 1, y: 0, z: 0 },
			stretch: 1
		});
		expect(flatFit.hit.point.x + flatFit.size).toBeLessThanOrEqual(6 + 1e-6);

		// Angled (+x, +z) face near its +x edge (x = 9.9, z = 6.1).
		const inv = Math.SQRT1_2;
		const diagHit = castSurface(s, { x: 19.9, y: 15, z: 16.1 }, { x: -inv, y: 0, z: -inv }, 30)!;
		expect(diagHit.normal.x).toBeCloseTo(inv, 6);
		expect(diagHit.normal.z).toBeCloseTo(inv, 6);
		const along = { x: inv, y: 0, z: -inv };
		const diagFit = fitFace({
			hit: diagHit,
			size: 0.55,
			strength: 1,
			along,
			stretch: 1
		});
		// Still on the angled plane and not protruding past x = 10.
		expect(diagFit.hit.point.x + diagFit.hit.point.z).toBeCloseTo(16, 6);
		expect(diagFit.hit.point.x + diagFit.size * inv).toBeLessThanOrEqual(10 + 1e-6);
	});

	it('lets spheres pass through the cut corner air and pushes out along the angled normal', () => {
		const b = chamfered();
		// Well outside the angled face (x + z = 19 > 16, distance = 3/sqrt(2) ≈ 2.12 > 1).
		expect(pushOut([b], { x: 9.5, y: 15, z: 9.5 }, 1)).toBeNull();
		const pass = sweep([b], { x: 9.5, y: 15, z: 20 }, { x: 9.5, y: 15, z: 9.5 }, 1);
		expect(pass.normal).toBeNull();

		// Just outside the middle of the (+x, +z) angled face: (8, 15, 8) + 0.5 * (inv, 0, inv).
		const inv = Math.SQRT1_2;
		const out = pushOut([b], { x: 8 + 0.5 * inv, y: 15, z: 8 + 0.5 * inv }, 1)!;
		expect(out).not.toBeNull();
		expect(out.normal.x).toBeCloseTo(inv, 6);
		expect(out.normal.y).toBeCloseTo(0, 6);
		expect(out.normal.z).toBeCloseTo(inv, 6);
		expect(out.depth).toBeCloseTo(0.5, 6);
	});

	it('clears chamfer on a collapsed building and restores it on a new run', () => {
		const layout = cityOf(5);
		const id = layout.buildings.findIndex((b) => b.parts.some((p) => p.shape === 'chamfer'));
		expect(id).toBeGreaterThanOrEqual(0);
		const proxies = cityProxies(layout);
		const mine = partBoxes(layout, proxies, id).find((b) => b.chamfer)!;
		expect(mine).toBeDefined();
		const before = mine.chamfer;
		const was = collapseBoxes(layout, proxies, id, rubbleShape(layout, id));
		expect(mine.chamfer).toBeUndefined();
		restoreBoxes(was);
		expect(mine.chamfer).toBe(before);
	});
});
