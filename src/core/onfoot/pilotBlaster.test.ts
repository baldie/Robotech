import { describe, expect, it } from 'vitest';
import { rotateVector } from '../math';
import { jointFrames, pilotBody, type PilotBodyInput } from './pilotRig';

const STILL: PilotBodyInput = { stride: 0, gait: 0, crouch: 0, air: 0, vy: 0 };
/** The gun hand and which way its forearm points, in the model's frame (+z ahead, +y up). */
function arm(input: PilotBodyInput, side: 'L' | 'R') {
	const { at, turn } = jointFrames(pilotBody(input));
	const out = { x: side === 'L' ? 1 : -1, y: 0, z: 0 };
	return { hand: at[`hand_${side}`], along: rotateVector(turn[`lower_arm_${side}`], out), at };
}

describe('the hand blaster held out (#2896)', () => {
	it.each([-0.6, 0, 0.7])('points along the look, up and down (%f rad)', (pitch) => {
		for (const side of ['L', 'R'] as const)
			for (const body of [STILL, { ...STILL, crouch: 1 }, { ...STILL, gait: 1, moving: 1 }]) {
				const { hand, along, at } = arm({ ...body, aim: { k: 1, pitch, side } }, side);
				expect(Math.asin(along.y)).toBeCloseTo(pitch, 1);
				expect(along.z).toBeGreaterThan(Math.cos(pitch) - 0.05);
				expect(hand.z - at[`upper_arm_${side}`].z).toBeGreaterThan(0.25);
			}
	});

	it('leaves the other arm and the legs be, and is not there at 0', () => {
		const held = pilotBody({ ...STILL, aim: { k: 1, pitch: 0.2, side: 'R' } });
		const plain = pilotBody(STILL);
		expect(held.joints.upper_arm_R).not.toEqual(plain.joints.upper_arm_R);
		expect(held.joints.upper_arm_L).toEqual(plain.joints.upper_arm_L);
		expect(held.joints.upper_leg_R).toEqual(plain.joints.upper_leg_R);
		expect(pilotBody({ ...STILL, aim: { k: 0, pitch: 0.2, side: 'R' } })).toEqual(plain);
	});
});
