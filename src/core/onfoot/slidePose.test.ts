// The pose of the slide off the Cyclone (#4042). David: "the free hand down on
// the ground, gun hand up and ready to fire".
import { describe, expect, it } from 'vitest';
import { add, rotateVector, type Quat, type Vec3 } from '../math';
import {
	contactPoints,
	jointFrames,
	pilotBody,
	SLIDE_ARM,
	type PilotBodyInput,
	type PilotBodyPose
} from './pilotRig';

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

/** The wrist of `side` on the Earth pilot, whose arm is its own (`SLIDE_ARM`), in the model's frame. */
function wristOf(body: PilotBodyPose, side: 'L' | 'R') {
	const { at, turn } = jointFrames(body);
	const s = side === 'L' ? 1 : -1;
	const { shoulder, upper, wrist } = SLIDE_ARM;
	const along = (q: Quat, v: Vec3) => rotateVector(q, { ...v, x: s * v.x });
	return add(
		add(at.chest, along(turn.chest, shoulder)),
		add(
			along(turn[`upper_arm_${side}`], { x: upper, y: 0, z: 0 }),
			along(turn[`lower_arm_${side}`], { x: wrist, y: 0, z: 0 })
		)
	);
}

describe('the slide pose (#4042)', () => {
	it.each(['R', 'L'] as const)(
		'has the free hand on the ground and the gun in %s up along the look, on its feet',
		(side) => {
			for (const pitch of [-0.4, 0, 0.5]) {
				const body = pilotBody({ ...SLIDING, aim: { k: 1, pitch, side } });
				const { at, turn } = jointFrames(body);
				const palm = wristOf(body, other[side]);
				expect(palm.y, 'the palm down').toBeGreaterThan(0);
				expect(palm.y).toBeLessThan(0.08);
				// The fingers lie along the ground, not into it.
				const fingers = rotateVector(turn[`hand_${other[side]}`], { x: 1, y: 0, z: 0 });
				expect(Math.abs(fingers.y)).toBeLessThan(0.1);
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
		const none: PilotBodyInput = { stride: 0.3, gait: 1, crouch: 1, air: 0, vy: 0, moving: 1 };
		expect(pilotBody({ ...none, slide: 0 })).toEqual(pilotBody(none));
		expect(wristOf(pilotBody(SLIDING), 'L').y).toBeLessThan(0.1);
	});
});
