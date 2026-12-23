// The depot comms mast stands solid (#1699): the craft, a round and the pilot
// all meet it, and it is gone once its depot falls.
import { describe, expect, it } from 'vitest';
import { collapseBoxes, restoreBoxes, rubbleShape } from '../city/ruin';
import { DEPOT_MAST, MAST_TIERS, mastRing, mastSolids } from './mast';
import { sim, depot, mast, nearMast, flyAt, fireAt, walkAcross } from './mastSolid.checks';

describe('the depot comms mast stands solid (#1699)', () => {
	it('is built from depotMast: the lattice in tiers round its triangle, then the pole to the light', () => {
		const boxes = mastSolids(mast);
		expect(boxes.length).toBe(MAST_TIERS + 1);
		expect(boxes[0]!.center.y - boxes[0]!.half.y).toBeCloseTo(mast.y);
		expect(boxes[MAST_TIERS - 1]!.center.y + boxes[MAST_TIERS - 1]!.half.y).toBeCloseTo(mast.head);
		const pole = boxes[MAST_TIERS]!;
		expect(pole.center.y + pole.half.y).toBeCloseTo(mast.light.y);
		expect(pole.center.y - pole.half.y).toBeCloseTo(mast.head);
		// Each tier holds the lattice's legs at its foot: never thinner than drawn.
		for (let k = 0; k < MAST_TIERS; k++) {
			const b = boxes[k]!;
			for (const [x, z] of mastRing(mast, k / MAST_TIERS)) {
				expect(Math.abs(x - b.center.x)).toBeLessThanOrEqual(b.half.x + 1e-9);
				expect(Math.abs(z - b.center.z)).toBeLessThanOrEqual(b.half.z + 1e-9);
			}
			// And thin: no wider than its foot's side.
			expect(Math.max(b.half.x, b.half.z) * 2).toBeLessThanOrEqual(DEPOT_MAST.foot + 1e-9);
		}
	});

	it('stops the craft, a round and the pilot, and lets them all through once its depot falls', () => {
		const flyY = mast.y + 20;
		const hits = flyAt(flyY);
		expect(hits.some((c) => nearMast(c.point))).toBe(true);
		const round = fireAt(15);
		expect(round).not.toBeNull();
		expect(nearMast(round!.point, mast, 1.5)).toBe(true);
		const pole = fireAt(DEPOT_MAST.height - 1);
		expect(pole && nearMast(pole.point, mast, 0.5)).toBe(true);
		const blocked = walkAcross();
		expect(blocked.reached).toBe(0);
		expect(blocked.along).toBeLessThan(-0.5);

		const was = collapseBoxes(
			sim.layout,
			sim.proxies,
			depot.building,
			rubbleShape(sim.layout, depot.building)
		);
		try {
			expect(flyAt(flyY).some((c) => nearMast(c.point))).toBe(false);
			const through = fireAt(15);
			expect(through === null || !nearMast(through.point, mast, 1.5)).toBe(true);
			// The pilot on the pile where its roof was walks on past where it stood.
			expect(walkAcross().reached).toBe(1);
		} finally {
			restoreBoxes(was);
		}
		// A new run puts it back.
		expect(flyAt(flyY).some((c) => nearMast(c.point))).toBe(true);
		expect(fireAt(15)).not.toBeNull();
	});
});
