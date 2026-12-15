import { describe, expect, it } from 'vitest';
import { createPilot } from '../../onfoot/pilot';
import { seatPose } from './seat';

/** The machine parked where the pilot got out, nose turned a quarter. */
const parked = {
	position: { x: -884.5, y: 7.9, z: -57.2 },
	orientation: { x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 },
	speed: 0
};

describe('the pose a page sends for its own seat (#1607)', () => {
	it("is the pilot's on foot, never the parked craft's, and the craft's in the seat", () => {
		const facing = 1.2;
		const pilot = createPilot({ x: -730.7, y: 0, z: 60.2 }, facing);
		const walking = seatPose({ craft: parked, foot: pilot }, 40);
		expect(walking.body).toBe('pilot');
		expect([walking.x, walking.y, walking.z]).toEqual([-730.7, 0, 60.2]);
		expect(walking.tick).toBe(40);
		// The body's heading as a turn about up, as the pilot's own view draws it.
		expect(walking.qx).toBe(0);
		expect(walking.qz).toBe(0);
		expect(walking.qy).toBeCloseTo(Math.sin(facing / 2), 12);
		expect(walking.qw).toBeCloseTo(Math.cos(facing / 2), 12);

		const flying = seatPose({ craft: parked, foot: null }, 41);
		expect(flying).toEqual({
			tick: 41,
			body: 'craft',
			x: -884.5,
			y: 7.9,
			z: -57.2,
			qx: 0,
			qy: Math.SQRT1_2,
			qz: 0,
			qw: Math.SQRT1_2
		});
	});
});
