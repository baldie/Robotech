import { describe, expect, it } from 'vitest';
import { GUARD, jointPositions, pilotBody, PILOT_JOINTS, type PilotBodyInput } from './pilotRig';

const STILL: PilotBodyInput = { stride: 0, gait: 0, crouch: 0, air: 0, vy: 0, moving: 0 };

describe('the MIA guard (#1102): arms up before the helmet, held still', () => {
	it('settles both hands above the shoulders and in front of the head', () => {
		const p = jointPositions(pilotBody({ ...STILL, guard: 1 }));
		for (const side of ['L', 'R'] as const) {
			const hand = p[`hand_${side}`];
			expect(hand.y, side).toBeGreaterThan(p[`upper_arm_${side}`].y + 0.1);
			expect(hand.z, side).toBeGreaterThan(p.head.z + 0.15);
			// Crossed: each fist over the far shoulder's side of the body's middle.
			expect(Math.sign(hand.x), side).toBe(side === 'L' ? -1 : 1);
		}
		// The left forearm in front of the right, so they cross rather than meet.
		expect(p.hand_L.z).toBeGreaterThan(p.hand_R.z);
	});

	it('braces: leans back, tucks the head, gives at the knees, the soles still on the floor', () => {
		const rest = jointPositions(pilotBody(STILL));
		const pose = pilotBody({ ...STILL, guard: 1 });
		const p = jointPositions(pose);
		expect(p.neck.z).toBeLessThan(rest.neck.z);
		expect(p.hips.y).toBeLessThan(rest.hips.y);
		expect(GUARD.nod).toBeGreaterThan(0);
		expect(pose.lift.y).toBeLessThan(0);
	});

	it('is the whole pose at 1: a breath, a stride or the kit change nothing, so it holds dead still', () => {
		const held = pilotBody({ ...STILL, guard: 1 });
		for (const input of [
			{ ...STILL, breath: { phase: 0.5, idle: 1 } },
			{ ...STILL, breath: { phase: 0.13, idle: 0.4 } },
			{ ...STILL, stride: 2.3, gait: 0.6, moving: 1, pace: 3 },
			{ ...STILL, carry: 1 },
			{ ...STILL, air: 0.7, vy: -3 }
		])
			expect(pilotBody({ ...input, guard: 1 })).toEqual(held);
	});

	it('blends in without a pop and leaves the body as it was at 0', () => {
		expect(pilotBody({ ...STILL, guard: 0 })).toEqual(pilotBody(STILL));
		let last = pilotBody(STILL);
		let worst = 0;
		for (let i = 1; i <= 20; i++) {
			const next = pilotBody({ ...STILL, guard: i / 20 });
			for (const name of PILOT_JOINTS) {
				const a = last.joints[name];
				const b = next.joints[name];
				if (!a || !b) continue;
				const d = Math.abs(a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w);
				worst = Math.max(worst, 2 * Math.acos(Math.min(1, d)));
			}
			last = next;
		}
		// About two radians of arm over twenty steps.
		expect(worst).toBeLessThan(0.3);
	});
});
