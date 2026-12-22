import { describe, expect, it } from 'vitest';
import { rotateVector } from '../math';
import { FREE_SPEED, freeEyeLooking, freeView, stepFreeEye } from './free';

const still = { forward: 0, right: 0, up: 0, turn: 0, tilt: 0, fast: false };

describe('free eye', () => {
	it('starts looking where it is told', () => {
		const eye = freeEyeLooking({ x: 0, y: 2, z: 0 }, { x: 10, y: 2, z: 0 });
		const view = freeView(eye);
		expect(view.target.x).toBeCloseTo(1, 9);
		expect(view.target.z).toBeCloseTo(0, 9);
	});

	it('walks forward, strafes right and climbs at walking pace', () => {
		const eye = freeEyeLooking({ x: 0, y: 2, z: 0 }, { x: 0, y: 2, z: 5 });
		const a = stepFreeEye(eye, { ...still, forward: 1 }, 1000);
		expect(a.position.z).toBeCloseTo(FREE_SPEED.walk, 9);
		const b = stepFreeEye(eye, { ...still, right: 1 }, 1000);
		// Looking down +z, right is +x (Babylon's left-handed frame).
		expect(b.position.x).toBeCloseTo(FREE_SPEED.walk, 9);
		const c = stepFreeEye(eye, { ...still, up: 1, fast: true }, 500);
		expect(c.position.y).toBeCloseTo(2 + FREE_SPEED.fast / 2, 9);
	});

	it('never looks straight up or down', () => {
		const eye = stepFreeEye(
			freeEyeLooking({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }),
			{ ...still, tilt: 5 },
			16
		);
		expect(eye.pitch).toBeLessThan(Math.PI / 2);
	});

	it('gives an orientation that turns +z onto the look direction', () => {
		const eye = freeEyeLooking({ x: 0, y: 0, z: 0 }, { x: 3, y: 2, z: -4 });
		const view = freeView(eye);
		const f = rotateVector(view.boomOrientation, { x: 0, y: 0, z: 1 });
		const l = Math.hypot(3, 2, 4);
		expect(f.x).toBeCloseTo(3 / l, 6);
		expect(f.y).toBeCloseTo(2 / l, 6);
		expect(f.z).toBeCloseTo(-4 / l, 6);
	});
});
