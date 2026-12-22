// The chase seat behind a driven car (#810), along the free look (#1496).
import { describe, expect, it } from 'vitest';
import { createPilot, PILOT, type Pilot } from '../onfoot/pilot';
import { driveCamera } from './camera';

const at = (yaw: number, pitch: number): Pilot => ({
	...createPilot({ x: 0, y: 0, z: 0 }, 0),
	yaw,
	pitch
});

describe('the camera behind a driven car', () => {
	it('sits behind the look, wherever it is turned (#1496)', () => {
		const side = driveCamera(at(Math.PI / 2, -0.12), null, 16, []);
		// Looking to the car's right (+x): the eye is out on its left, the aim right.
		expect(side.eye.x).toBeLessThan(-5);
		expect(side.target.x).toBeGreaterThan(5);
	});

	it('answers the whole on-foot pitch range: the eye rises looking down, the aim lifts looking up', () => {
		const heights = [-1, -0.6, -0.12].map((p) => driveCamera(at(0, p), null, 16, []).eye.y);
		expect(heights[0]).toBeGreaterThan(heights[1]!);
		expect(heights[1]).toBeGreaterThan(heights[2]!);
		const aims = [0.2, 0.8, PILOT.pitchMax].map(
			(p) => driveCamera(at(0, p), null, 16, []).target.y
		);
		expect(aims[1]).toBeGreaterThan(aims[0]!);
		expect(aims[2]).toBeGreaterThan(aims[1]!);
	});

	it('looks along the street as it did at the seat’s own pitch', () => {
		const v = driveCamera(at(0, -0.12), null, 16, []);
		expect(v.eye.y).toBeCloseTo(2.9, 6);
		expect(v.target.y).toBeCloseTo(1.1, 6);
	});
});
