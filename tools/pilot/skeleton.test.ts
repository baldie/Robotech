import { describe, expect, it } from 'vitest';
import { PILOT_REST } from '../../src/core/onfoot/pilotRig';
import { rotateVector } from '../../src/core/math';
import {
	between,
	bindPose,
	forward,
	inverseBind,
	modelRest,
	PILOT_JOINTS,
	type Landmarks
} from './skeleton';

/** A model standing like David's: arms hanging out a little, feet apart. */
const MARKS: Landmarks = {
	shoulder: { L: { x: 0.2, y: 1.37, z: -0.07 }, R: { x: -0.2, y: 1.37, z: -0.07 } },
	elbow: { L: { x: 0.27, y: 1.15, z: -0.09 }, R: { x: -0.27, y: 1.15, z: -0.09 } },
	wrist: { L: { x: 0.35, y: 0.92, z: -0.03 }, R: { x: -0.35, y: 0.92, z: -0.03 } },
	knee: { L: { x: 0.125, y: 0.52, z: -0.02 }, R: { x: -0.125, y: 0.52, z: -0.02 } },
	ankle: { L: { x: 0.19, y: 0.08, z: -0.03 }, R: { x: -0.19, y: 0.08, z: -0.03 } }
};
const close = (a: { x: number; y: number; z: number }, b: typeof a, digits = 6) => {
	expect(a.x).toBeCloseTo(b.x, digits);
	expect(a.y).toBeCloseTo(b.y, digits);
	expect(a.z).toBeCloseTo(b.z, digits);
};

describe('the TRELLIS pilot’s skeleton (#649)', () => {
	it('keeps the rig’s legs and spine, and takes the model’s arms', () => {
		const rest = modelRest(MARKS);
		for (const j of [
			'hips',
			'spine',
			'chest',
			'neck',
			'head',
			'upper_leg_L',
			'lower_leg_R',
			'foot_L'
		] as const)
			expect(rest[j]).toEqual(PILOT_REST[j]);
		const chest = { x: 0, y: 0.98 + 0.1 + 0.14, z: 0 };
		close(rest.upper_arm_L.at, { x: 0.2 - chest.x, y: 1.37 - chest.y, z: -0.07 });
		expect(rest.lower_arm_L.at.x).toBeCloseTo(Math.hypot(0.07, 0.22, 0.02), 6);
		expect(rest.lower_arm_R.at.x).toBeCloseTo(-Math.hypot(0.07, 0.22, 0.02), 6);
		for (const j of PILOT_JOINTS) expect(rest[j].parent, j).toBe(PILOT_REST[j].parent);
	});

	it('is bound in the model’s pose: the elbows and wrists where the model has them, the feet flat', () => {
		const rest = modelRest(MARKS);
		const bind = forward(rest, bindPose(rest, MARKS));
		for (const s of ['L', 'R'] as const) {
			close(bind[`upper_arm_${s}`].at, MARKS.shoulder[s]);
			close(bind[`lower_arm_${s}`].at, MARKS.elbow[s]);
			close(bind[`hand_${s}`].at, MARKS.wrist[s]);
			// The knee along the model's thigh, the rig's thigh long.
			const hip = bind[`upper_leg_${s}`].at;
			const knee = bind[`lower_leg_${s}`].at;
			expect(Math.hypot(knee.x - hip.x, knee.y - hip.y, knee.z - hip.z)).toBeCloseTo(0.4, 6);
			const foot = bind[`foot_${s}`].turn;
			close(rotateVector(foot, { x: 0, y: 0, z: 1 }), { x: 0, y: 0, z: 1 });
			close(rotateVector(foot, { x: 0, y: 1, z: 0 }), { x: 0, y: 1, z: 0 });
		}
	});

	it('undoes each joint’s bind with its inverse bind matrix', () => {
		const at = { x: 0.2, y: 1.3, z: -0.1 };
		const turn = between({ x: 1, y: 0, z: 0 }, { x: 0.3, y: -1, z: 0.1 });
		const m = inverseBind(at, turn);
		// A point one along the bone's x, in the world, comes back to (1, 0, 0).
		const p = rotateVector(turn, { x: 1, y: 0, z: 0 });
		const w = { x: at.x + p.x, y: at.y + p.y, z: at.z + p.z };
		const q = {
			x: m[0]! * w.x + m[4]! * w.y + m[8]! * w.z + m[12]!,
			y: m[1]! * w.x + m[5]! * w.y + m[9]! * w.z + m[13]!,
			z: m[2]! * w.x + m[6]! * w.y + m[10]! * w.z + m[14]!
		};
		close(q, { x: 1, y: 0, z: 0 });
	});
});
