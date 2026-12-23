import { describe, expect, it } from 'vitest';
import type { ChaseView } from './chase';
import { LIFT_CAM, liftOverhead, liftOverheadWeight, overheadView } from './liftOverhead';
import { facing, riding } from './liftOverhead.checks';

describe('the camera overhead on the hangar lift (#2419)', () => {
	it('is the chase seat at a stop, overhead through the travel, easing in and out', () => {
		expect(liftOverheadWeight(null)).toBe(0);
		expect(liftOverheadWeight(riding(null, 0))).toBe(0);
		expect(liftOverheadWeight(riding(null, 1))).toBe(0);
		// The ride up waits under its door at the bottom: not yet.
		expect(liftOverheadWeight(riding('up', 1))).toBe(0);
		expect(liftOverheadWeight(riding('down', 0))).toBe(0);
		for (const d of [0.2, 0.5, 0.8]) {
			expect(liftOverheadWeight(riding('down', d))).toBe(1);
			expect(liftOverheadWeight(riding('up', d))).toBe(1);
		}
		const half = LIFT_CAM.ease / 2;
		expect(liftOverheadWeight(riding('down', half))).toBeCloseTo(0.5);
		expect(liftOverheadWeight(riding('up', half))).toBeCloseTo(0.5);
		expect(liftOverheadWeight(riding('down', 1 - half))).toBeCloseTo(0.5);
	});

	it('looks straight down on the machine, its nose at the top of the frame', () => {
		const at = { x: 10, y: -5, z: 20 };
		const v = overheadView(at, facing(Math.PI / 2));
		expect(v.eye).toEqual({ x: 10, y: -5 + LIFT_CAM.height, z: 20 });
		expect(v.target).toEqual(at);
		// Yaw +90 degrees turns +z to +x: the nose.
		expect(v.up.x).toBeCloseTo(1);
		expect(v.up.z).toBeCloseTo(0);
	});

	it('leaves the chase seat alone at weight 0 and replaces it at 1', () => {
		const chase: ChaseView = {
			eye: { x: 0, y: 8, z: -32 },
			target: { x: 0, y: 0, z: 0 },
			up: { x: 0, y: 1, z: 0 },
			boomOrientation: { x: 0, y: 0, z: 0, w: 1 }
		};
		expect(liftOverhead(chase, { x: 0, y: 0, z: 0 }, facing(0), 0)).toBe(chase);
		expect(liftOverhead(chase, { x: 0, y: 0, z: 0 }, facing(0), 1).eye).toEqual({
			x: 0,
			y: LIFT_CAM.height,
			z: 0
		});
		const halfway = liftOverhead(chase, { x: 0, y: 0, z: 0 }, facing(0), 0.5);
		expect(Math.hypot(halfway.up.x, halfway.up.y, halfway.up.z)).toBeCloseTo(1);
	});
});
