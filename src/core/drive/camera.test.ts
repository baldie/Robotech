// The chase seat behind a driven car (#810), along the free look (#1496).
import { describe, expect, it } from 'vitest';
import { createPilot, PILOT, type Pilot } from '../onfoot/pilot';
import { BIKE_CAMERA, CAR_MIN_ZOOM, DRIVE_CAMERA, DRIVE_FIRST_PERSON, driveCamera } from './camera';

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

	it('scales car and Cyclone distance and switches to first person with free look (#3396)', () => {
		for (const cfg of [DRIVE_CAMERA, BIKE_CAMERA]) {
			const def = driveCamera(at(0, -0.12), null, 16, [], cfg);
			const near = driveCamera(at(0, -0.12), null, 16, [], cfg, { scale: 0.5, firstPerson: false });
			const far = driveCamera(at(0, -0.12), null, 16, [], cfg, { scale: 1.5, firstPerson: false });
			const expectedNear = cfg === DRIVE_CAMERA ? CAR_MIN_ZOOM.back : Math.abs(def.eye.z) * 0.5;
			expect(Math.abs(near.eye.z)).toBeCloseTo(expectedNear, 6);
			expect(Math.abs(far.eye.z)).toBeCloseTo(Math.abs(def.eye.z) * 1.5, 6);

			const fp = driveCamera(at(0.5, 0.25), null, 16, [], cfg, { scale: 0.5, firstPerson: true });
			const expectedY = cfg === BIKE_CAMERA ? DRIVE_FIRST_PERSON.bikeUp : DRIVE_FIRST_PERSON.carUp;
			expect(fp.eye).toEqual({ x: 0, y: expectedY, z: 0 });
			expect(fp.target.x).toBeGreaterThan(0);
			expect(fp.target.y).toBeGreaterThan(expectedY);
			expect(fp.target.z).toBeGreaterThan(0);
		}
		// Driver seat offset applies in a car in first person.
		const driver = driveCamera(
			at(0, 0),
			null,
			16,
			[],
			DRIVE_CAMERA,
			{ scale: 0.5, firstPerson: true },
			{ right: -0.45, ahead: 0.2 }
		);
		expect(driver.eye.x).toBeCloseTo(-0.45, 6);
		expect(driver.eye.z).toBeCloseTo(0.2, 6);
	});
});
