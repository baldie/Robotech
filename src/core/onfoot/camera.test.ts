import { describe, expect, it } from 'vitest';
import { box } from '../collision/proxy';
import { STEP_MS } from '../loop';
import { blendViews, boomClear, carCamera, doorLeaves, footCamera, SHOULDER } from './camera';
import { createPilot, lookFrom, PILOT } from './pilot';

describe('the camera on foot (#222)', () => {
	it('orbits round the pilot as the look tilts, and never into the ground (#397)', () => {
		const at = (pitch: number) =>
			footCamera({ ...createPilot({ x: 0, y: 0, z: 0 }, 0), pitch }, null, STEP_MS, PILOT, []);
		const level = at(0);
		const up = at(PILOT.pitchMax);
		const down = at(PILOT.pitchMin);
		// Looking up, the eye swings low and the aim high; down, the other way.
		expect(up.target.y).toBeGreaterThan(level.target.y + 5);
		expect(up.eye.y).toBeLessThan(level.eye.y);
		expect(up.eye.y).toBeGreaterThanOrEqual(SHOULDER.floorClear - 1e-9);
		expect(down.eye.y).toBeGreaterThan(level.eye.y);
		expect(down.target.y).toBeLessThan(level.target.y);
	});

	it('sits behind and over the right shoulder, looking where the pilot looks', () => {
		const pilot = { ...createPilot({ x: 0, y: 0, z: 0 }, 0), pitch: 0 };
		const v = footCamera(pilot, null, STEP_MS, PILOT, []);
		expect(v.eye.z).toBeCloseTo(-SHOULDER.back, 6);
		expect(v.eye.x).toBeCloseTo(SHOULDER.right, 6);
		expect(v.eye.y).toBeGreaterThan(PILOT.height - 0.2);
		expect(v.eye.y).toBeLessThan(PILOT.height + 0.5);
		expect(v.target.z).toBeGreaterThan(5);
		expect(v.up).toEqual({ x: 0, y: 1, z: 0 });
	});

	it('pulls in to a wall behind the pilot', () => {
		const pilot = { ...createPilot({ x: 0, y: 0, z: 0 }, 0), pitch: 0 };
		const wall = box({ x: 0, y: 2, z: -1.2 }, { x: 5, y: 2, z: 0.1 });
		const v = footCamera(pilot, null, STEP_MS, PILOT, [wall]);
		expect(v.eye.z).toBeGreaterThan(-1.2 + 0.1);
	});

	it('eases its height up a step rather than jolting', () => {
		const pilot = { ...createPilot({ x: 0, y: 0, z: 0 }, 0), pitch: 0 };
		const before = footCamera(pilot, null, STEP_MS, PILOT, []);
		const up = { ...pilot, position: { x: 0, y: 0.4, z: 0 } };
		const after = footCamera(up, before, STEP_MS, PILOT, []);
		expect(after.eye.y - before.eye.y).toBeGreaterThan(0);
		expect(after.eye.y - before.eye.y).toBeLessThan(0.2);
	});

	it('keeps the eye on the pilot side of a doorway', () => {
		const leaf = doorLeaves([{ a: [-1.2, 0], b: [1.2, 0], out: [0, -1], y0: 0.3, y1: 3 }]);
		// Inside (+z), looking further in: the eye would be out past the facade.
		const pilot = { ...createPilot({ x: 0, y: 0.3, z: 1 }, 0), pitch: 0 };
		const v = footCamera(pilot, null, STEP_MS, PILOT, leaf);
		expect(v.eye.z).toBeGreaterThan(0);
		expect(boomClear({ x: 0, y: 1, z: 5 }, { x: 0, y: 1, z: 6 }, leaf, 0.2)).toBe(1);
	});
});

describe('the camera in a lift car (#634)', () => {
	it('looks from the pilot’s own eyes, along the look, so the reticle is the line the buttons take', () => {
		const pilot = { ...createPilot({ x: 2, y: 30, z: -1 }, 0.7), pitch: -0.3 };
		const view = carCamera(pilot, PILOT);
		const { head, dir } = lookFrom(pilot, PILOT);
		expect(view.eye).toEqual(head);
		const d = {
			x: view.target.x - view.eye.x,
			y: view.target.y - view.eye.y,
			z: view.target.z - view.eye.z
		};
		const l = Math.hypot(d.x, d.y, d.z);
		expect(d.x / l).toBeCloseTo(dir.x, 9);
		expect(d.y / l).toBeCloseTo(dir.y, 9);
		expect(d.z / l).toBeCloseTo(dir.z, 9);
		expect(view.floor).toBe(30);
	});

	it('swings between the shoulder and the eyes without a cut', () => {
		const pilot = createPilot({ x: 0, y: 0, z: 0 }, 0);
		const out = footCamera(pilot, null, STEP_MS, PILOT, []);
		const inn = carCamera(pilot, PILOT);
		expect(blendViews(out, inn, 0)).toEqual(out);
		expect(blendViews(out, inn, 1).eye).toEqual(inn.eye);
		const half = blendViews(out, inn, 0.5);
		expect(half.eye.x).toBeCloseTo((out.eye.x + inn.eye.x) / 2, 9);
		expect(half.target.z).toBeCloseTo((out.target.z + inn.target.z) / 2, 9);
	});
});
