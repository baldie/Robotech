import { describe, expect, it } from 'vitest';
import { box, type Box } from '../collision/proxy';
import { floorBelow } from '../collision/floor';
import type { Placement } from '../city/dressing';
import { STEP_MS } from '../loop';
import type { FootSurroundings } from '../onfoot/exit';
import {
	boardCar,
	carNow,
	DRIVE,
	drivableCars,
	groundTilt,
	parkCar,
	STILL,
	stepDrive,
	TILT_MAX,
	type Drive
} from './drive';
import { crawl } from './gasButton.checks';

// Cars sit on the ground under their four wheels (#2331), not level on the floor under their middle.
const road: Box = box({ x: 0, y: -1, z: 0 }, { x: 500, y: 1, z: 500 });
/** A raised pavement 0.15 m high, everything at z >= `from`. */
const pavementAhead = (from: number): Box =>
	box({ x: 0, y: 0.075, z: from + 250 }, { x: 500, y: 0.075, z: 250 });
/** The same, everything at x >= `from`: the car's right as it points down +z. */
const pavementRight = (from: number): Box =>
	box({ x: from + 250, y: 0.075, z: 0 }, { x: 250, y: 0.075, z: 500 });
const world = (...boxes: Box[]): FootSurroundings => ({ near: () => boxes });
const floor = (boxes: Box[]) => (x: number, y: number, z: number) => floorBelow(boxes, x, y, z);

const hatch: Placement = { item: 'rivercars/hatch', x: 0, y: 0, z: 0, yaw: 0, scale: 1, prop: 0 };
const [parked] = drivableCars([hatch]);
const at = (z = 0) => ({ x: 0, y: 0, z, heading: 0 });
const settle = (d: Drive, w: FootSurroundings, steps = 60) => {
	for (let i = 0; i < steps; i++) d = stepDrive(d, parked!, STILL, w, STEP_MS).drive;
	return d;
};
/** Where a wheel's ground meets the drawn body: the plane at a wheel spot over the car's y. */
const planeAt = (t: { pitch: number; roll: number; lift: number }, right: number, ahead: number) =>
	t.lift - Math.tan(t.pitch) * ahead + Math.tan(t.roll) * right;

describe('cars follow the ground under their wheels (#2331)', () => {
	it('sits level on a flat road', () => {
		expect(groundTilt(floor([road]), at(), parked!, DRIVE.kerb)).toEqual({
			pitch: 0,
			roll: 0,
			lift: 0
		});
	});

	it('front wheels up a kerb, the back on the road: the nose rises and both axles meet their ground', () => {
		const t = groundTilt(floor([road, pavementAhead(0.5)]), at(), parked!, DRIVE.kerb);
		// + is nose down: the nose up is negative.
		expect(t.pitch).toBeLessThan(-0.02);
		expect(t.roll).toBe(0);
		const along = parked!.hd * 0.72;
		expect(planeAt(t, 0, along)).toBeCloseTo(0.15, 6);
		expect(planeAt(t, 0, -along)).toBeCloseTo(0, 6);
	});

	it('one side on the pavement: it rolls, that side up', () => {
		const t = groundTilt(floor([road, pavementRight(0.3)]), at(), parked!, DRIVE.kerb);
		// + is its right side up.
		expect(t.roll).toBeGreaterThan(0.02);
		expect(t.pitch).toBe(0);
		const across = parked!.hw * 0.8;
		expect(planeAt(t, across, 0)).toBeCloseTo(0.15, 6);
		expect(planeAt(t, -across, 0)).toBeCloseTo(0, 6);
	});

	it('over a drop, a wheel hangs no further than the cap', () => {
		const ledge = box({ x: 0, y: -1, z: -250 + 0.5 }, { x: 500, y: 1, z: 250 });
		const t = groundTilt(floor([ledge]), at(), parked!, DRIVE.kerb);
		expect(t.pitch).toBeGreaterThan(0);
		expect(t.pitch).toBeLessThanOrEqual(TILT_MAX);
	});

	it('driven: eases to the kerb, keeps its angle parked and boarded again, levels out on flat ground', () => {
		const kerbed = world(road, pavementAhead(0.5));
		const d = settle(boardCar({ car: parked!, runs: true }, undefined), kerbed);
		const want = groundTilt(floor([road, pavementAhead(0.5)]), at(), parked!, DRIVE.kerb);
		expect(d.tilt!.pitch).toBeCloseTo(want.pitch, 4);
		expect(d.tilt!.lift).toBeCloseTo(want.lift, 4);
		// Out of it: the parked car keeps the angle; back in, it starts from there.
		const left = parkCar(d);
		expect(left.tilt).toEqual(d.tilt);
		expect(carNow(parked!, [left]).tilt).toEqual(d.tilt);
		const again = boardCar({ car: parked!, runs: true }, [left]);
		expect(again.tilt).toEqual(d.tilt);
		// Onto flat ground: it levels out over a few steps, not in one.
		const one = stepDrive(again, parked!, STILL, world(road), STEP_MS).drive;
		expect(one.tilt!.pitch).toBeLessThan(0);
		expect(one.tilt!.pitch).toBeGreaterThan(d.tilt!.pitch);
		const flat = settle(one, world(road));
		expect(flat.tilt).toEqual({ pitch: 0, roll: 0, lift: 0 });
	});

	it('climbing a kerb, the drawn body never jumps as the middle steps up', () => {
		let d = boardCar({ car: parked!, runs: true }, undefined);
		const w = world(road, pavementAhead(4));
		let last = d.y + (d.tilt?.lift ?? 0);
		let worst = 0;
		for (let i = 0; i < 240; i++) {
			d = stepDrive(d, parked!, crawl(d, 0.3 * DRIVE.classes[parked!.cls].top), w, STEP_MS).drive;
			const drawn = d.y + (d.tilt?.lift ?? 0);
			worst = Math.max(worst, Math.abs(drawn - last));
			last = drawn;
		}
		// Up on the pavement by the end, its middle and all four wheels.
		expect(d.z).toBeGreaterThan(4 + parked!.hd);
		expect(d.y).toBeCloseTo(0.15, 6);
		// The middle's 0.15 m step never shows as one: the body climbs in small steps.
		expect(worst).toBeLessThan(0.05);
	});
});
