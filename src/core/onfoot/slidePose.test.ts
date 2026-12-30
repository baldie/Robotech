// The pose of the slide off the Cyclone (#4042). David: "the free hand down on
// the ground, gun hand up and ready to fire".
import { describe, expect, it } from 'vitest';
import { rotateVector } from '../math';
import { contactPoints, jointFrames, pilotBody, type PilotBodyInput } from './pilotRig';

const SLIDING: PilotBodyInput = {
	stride: 0.3,
	gait: 1,
	crouch: 1,
	air: 0,
	vy: 0,
	moving: 1,
	slide: 1
};
const other = { L: 'R', R: 'L' } as const;

describe('the slide pose (#4042)', () => {
	it.each(['R', 'L'] as const)(
		'has the free hand on the ground and the gun in %s up along the look, on its feet',
		(side) => {
			for (const pitch of [-0.4, 0, 0.5]) {
				const body = pilotBody({ ...SLIDING, aim: { k: 1, pitch, side } });
				const { at, turn } = jointFrames(body);
				const palm = at[`hand_${other[side]}`];
				expect(palm.y, 'the palm down').toBeGreaterThan(0);
				expect(palm.y).toBeLessThan(0.08);
				// Its fingers end near the floor, not through it.
				const tip = rotateVector(turn[`fingers_2_${other[side]}`], {
					x: other[side] === 'L' ? 0.03 : -0.03,
					y: 0,
					z: 0
				});
				expect(at[`fingers_2_${other[side]}`].y + tip.y).toBeGreaterThan(-0.02);
				const gun = at[`hand_${side}`];
				expect(gun.y, 'the gun up').toBeGreaterThan(0.45);
				const elbow = at[`lower_arm_${side}`];
				const [dy, dz] = [gun.y - elbow.y, gun.z - elbow.z];
				expect(Math.atan2(dy, dz), 'along the look').toBeCloseTo(pitch, 2);
				// Low, and nothing of it under the ground.
				expect(at.head.y).toBeLessThan(1.15);
				expect(Math.min(...contactPoints(body).map((p) => p.y))).toBeCloseTo(0, 5);
				expect(at.hips.y).toBeGreaterThan(0.2);
			}
		}
	);

	it('gives way to the MIA guard, and is nothing at 0', () => {
		const guard = { ...SLIDING, guard: 1 };
		expect(pilotBody(guard)).toEqual(pilotBody({ ...guard, slide: 0 }));
		const { slide: _, ...none } = SLIDING;
		expect(pilotBody({ ...none, slide: 0 })).toEqual(pilotBody(none));
		expect(jointFrames(pilotBody(SLIDING)).at.hand_L.y).toBeLessThan(0.1);
	});
});
