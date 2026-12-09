import { describe, expect, it } from 'vitest';
import { box } from '../collision/proxy';
import { STEP_MS } from '../loop';
import { boomClear, doorLeaves, footCamera, SHOULDER } from './camera';
import { createPilot, PILOT } from './pilot';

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
