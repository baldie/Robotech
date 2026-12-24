import { describe, expect, it } from 'vitest';
import { bodyTilt, rollShift } from '../../core/drive';
import { rotateVector } from '../../core/math';
import { instanceMatrix } from './kitFrame';
import { seatedPose } from './seatedPose';

describe('the pilot sat in a tipped car (#2461)', () => {
	it('tips and lifts exactly as the car is drawn: up a ramp, round a turn', () => {
		const seat = { seat: 'driver', right: -0.33, up: 0.22, ahead: 0.08 } as const;
		for (const [pitch, roll, facing] of [
			[0.165, 0, 1.57],
			[-0.165, 0.05, -2.1],
			[0, -0.06, 0.4],
			[0, 0, 3]
		] as const) {
			const tilt = bodyTilt(
				{ pitch: 0.02, roll: 0.03, tilt: { pitch, roll, lift: 0.04 } },
				{ hw: 1, hd: 2.4 }
			);
			const pose = seatedPose(10, -5, 20, facing, { ...seat, tilt });
			// The car's own matrix, as driveView writes it, on the seat's spot and on a point over it.
			const m = new Float32Array(16);
			instanceMatrix(m, 0, 10, -5 + tilt.lift, 20, facing, 1, 1, tilt.pitch, 1, tilt.roll);
			const at = (x: number, y: number, z: number) =>
				[0, 1, 2].map((k) => m[k]! * x + m[4 + k]! * y + m[8 + k]! * z + m[12 + k]!);
			const spot = at(seat.right, seat.up, seat.ahead);
			[pose.x, pose.y, pose.z].forEach((v, k) => expect(v).toBeCloseTo(spot[k]!, 5));
			const head = rotateVector(pose.turn!, { x: 0, y: 1, z: 0 });
			const over = at(seat.right, seat.up + 1, seat.ahead);
			[pose.x + head.x, pose.y + head.y, pose.z + head.z].forEach((v, k) =>
				expect(v).toBeCloseTo(over[k]!, 5)
			);
		}
	});
});

describe('a thrown car rolling about its middle (#2886)', () => {
	it('keeps its middle in one place all the way round, as the car is drawn', () => {
		const [heading, pitch, mid] = [0.7, -0.3, 0.75];
		const middle = (roll: number) => {
			const by = rollShift(heading, { pitch, roll, lift: 0, mid });
			const m = new Float32Array(16);
			instanceMatrix(m, 0, by.x, by.y, by.z, heading, 1, 1, pitch, 1, roll);
			return [0, 1, 2].map((k) => m[4 + k]! * mid + m[12 + k]!);
		};
		const still = middle(0);
		for (let roll = 0; roll < 7; roll += 0.5)
			middle(roll).forEach((v, k) => expect(v).toBeCloseTo(still[k]!, 5));
	});
});
