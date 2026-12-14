// Every camera rig kept off the hull's corners and bulges (#1401): one city,
// a sample of its faces and headings. The exhaustive case is
// hullEdge.sweep.test.ts.
import { describe, expect, it } from 'vitest';
import { cityHold, cityVolume, holdVolume, hullEdgeVolume, HOLD_CLEARANCE } from './hull';
import { checkHullEdges, RIGS, slideAlong, solve } from './hullEdge.checks';
import { macrossCity } from '../city/levels';
import { CITY } from '../city/layout';
import { bulgeDepth, depthZ, inHull } from '../city/hull';

describe('the hold less the hull (#1401)', () => {
	const layout = macrossCity(5);
	const hull = layout.hull!;
	const b = hull.bulges.find((h) => h.wall === 'south')!;

	it('is negative behind a bulge and a corner, as deep as the box elsewhere', () => {
		const volume = hullEdgeVolume(holdVolume(cityHold()), hull);
		const box = holdVolume(cityHold());
		// Behind the bulge's plateau, inside the old box.
		const behind = { x: b.x, y: 40, z: CITY.z0 + b.depth / 2 };
		expect(box.depth(behind)).toBeGreaterThan(10);
		expect(volume.depth(behind)).toBeLessThan(-10);
		// 20 m in front of the plateau: 20 m.
		expect(volume.depth({ x: b.x, y: 40, z: CITY.z0 + b.depth + 20 })).toBeCloseTo(20, 1);
		// In the -x end's rounded corner, a few metres off the walls' meeting.
		expect(volume.depth({ x: CITY.x0 + 5, y: 40, z: CITY.z0 + 5 })).toBeLessThan(0);
		// Mid-hold: the box's own depth.
		const mid = { x: 0, y: 200, z: 0 };
		expect(volume.depth(mid)).toBe(box.depth(mid));
	});

	it('the city volume carries it', () => {
		expect(cityVolume(layout).depth({ x: b.x, y: 40, z: CITY.z0 + b.depth / 2 })).toBeLessThan(0);
	});

	it("the screenshot's case: the seat swung behind a bulge comes back in front of it", () => {
		const volume = cityVolume(layout);
		const x = b.x + b.top + b.ramp * 0.3;
		const target = { x, y: 24, z: depthZ('south', bulgeDepth(b, x) + 10) };
		// The boom behind and toward the wall, as the capture pose (?at=hullbulge) leaves it.
		const eye = { x: x - 30, y: 32, z: target.z - 11 };
		expect(inHull(hull, eye.x, eye.z)).toBe(true);
		for (const rig of RIGS) {
			const solved = solve(rig, volume, target, eye);
			expect(inHull(hull, solved.eye.x, solved.eye.z), rig).toBe(false);
			expect(volume.depth(solved.eye), rig).toBeGreaterThanOrEqual(HOLD_CLEARANCE.foot - 1e-6);
			// Pulled in along the boom: the target is still framed, the eye on its line.
			const a = { x: eye.x - target.x, y: eye.y - target.y, z: eye.z - target.z };
			const k = {
				x: solved.eye.x - target.x,
				y: solved.eye.y - target.y,
				z: solved.eye.z - target.z
			};
			const cos =
				(a.x * k.x + a.y * k.y + a.z * k.z) /
				(Math.hypot(a.x, a.y, a.z) * Math.hypot(k.x, k.y, k.z));
			expect(cos, rig).toBeGreaterThan(0.999);
		}
	});

	it('every rig, a sample of faces, heights and headings', () => {
		checkHullEdges(5, {
			every: 5,
			heights: [2, 120, 418],
			offs: [0.25, 4, 30],
			yaws: 12,
			pitches: [-0.4, 0, 0.4],
			lengths: [8, 32]
		});
	}, 60_000);

	it('slid along every face, the eye never snaps or jitters', () => {
		for (const rig of RIGS) {
			const r = slideAlong(5, rig, { off: 12, swing: 0.35, boom: 32, step: 0.5, y: 24 });
			expect(r.faults, rig).toEqual([]);
			// Half a metre a step for the craft: the eye never lets out by more than that.
			expect(r.outward, `${rig} at ${r.at}`).toBeLessThan(0.75);
			// In as it passes a corner or a bulge, out after: a turn or two a face, never a flicker.
			expect(r.reversals, rig).toBeLessThanOrEqual(4);
		}
	}, 60_000);
});
