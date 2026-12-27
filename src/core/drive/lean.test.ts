import { describe, expect, it } from 'vitest';
import { box, type Box } from '../collision/proxy';
import type { Placement } from '../city/dressing';
import type { FootIntent } from '../onfoot/pilot';
import { STEP_MS } from '../loop';
import type { FootSurroundings } from '../onfoot/exit';
import { boardCar, DRIVE, drivableCars, STILL, stepDrive, type Drive } from './drive';
import { GAS } from './gasButton.checks';

// The body's lean on its springs (#1342): a view effect stepped in core.
const street: Box = box({ x: 0, y: -1, z: 0 }, { x: 2000, y: 1, z: 2000 });
const open: FootSurroundings = { near: () => [street] };
const car = (item: Placement['item'], x: number): Placement => ({
	item,
	x,
	y: 0,
	z: 0,
	yaw: 0,
	scale: 1,
	prop: 0
});
const cars = drivableCars([car('rivercars/hatch', 0), car('rivercars/van', 20)]);
const gas = GAS;
const board = (id: number) => boardCar({ car: cars[id]!, runs: true }, undefined);
const drive = (
	d: Drive,
	intent: FootIntent,
	steps: number,
	peak?: { roll: number; pitch: number }
) => {
	for (let i = 0; i < steps; i++) {
		d = stepDrive(d, cars[d.id]!, intent, open, STEP_MS).drive;
		if (peak) {
			peak.roll = Math.max(peak.roll, Math.abs(d.roll));
			peak.pitch = Math.max(peak.pitch, Math.abs(d.pitch));
		}
	}
	return d;
};

describe('suspension roll (#1342)', () => {
	it('boards level, and a straight run at speed keeps it level', () => {
		const d = board(0);
		expect([d.roll, d.pitch]).toEqual([0, 0]);
		const cruising = drive(drive(d, gas, 240), gas, 120);
		expect(cruising.roll).toBe(0);
		// Holding top speed the drag and the throttle trade a step at a time: a twitch under 0.05°.
		expect(Math.abs(cruising.pitch)).toBeLessThan(1e-3);
	});

	it('rolls out of the turn: left and right the opposite ways, the same size', () => {
		const fast = drive(board(0), gas, 180);
		const right = drive(fast, { ...gas, right: 1 }, 30);
		const left = drive(fast, { ...gas, right: -1 }, 30);
		// + raises its right side: a right turn throws the body out to the left.
		expect(right.roll).toBeGreaterThan(0.02);
		expect(left.roll).toBeLessThan(-0.02);
		expect(left.roll).toBeCloseTo(-right.roll, 9);
	});

	it('is capped at a few degrees, the van lower and slower than the small car', () => {
		const peak = { roll: 0, pitch: 0 };
		const small = drive(drive(board(0), gas, 180, peak), { ...gas, right: 1 }, 300, peak);
		expect(peak.roll).toBeLessThanOrEqual(DRIVE.classes.car.lean.roll);
		expect(peak.roll).toBeLessThan((4 * Math.PI) / 180);
		const vanPeak = { roll: 0, pitch: 0 };
		drive(drive(board(1), gas, 180), { ...gas, right: 1 }, 300, vanPeak);
		expect(vanPeak.roll).toBeLessThan(peak.roll);
		// Slower too: a quarter second into the same turn, the van has come further short of its own most.
		const quick = drive(drive(board(0), gas, 180), { ...gas, right: 1 }, 15);
		const slow = drive(drive(board(1), gas, 180), { ...gas, right: 1 }, 15);
		expect(slow.roll / DRIVE.classes.van.lean.roll).toBeLessThan(
			quick.roll / DRIVE.classes.car.lean.roll
		);
		expect(small.roll).toBeGreaterThan(0);
	});

	it('settles back level once the wheel straightens', () => {
		const turning = drive(drive(board(0), gas, 180), { ...gas, right: 1 }, 60);
		expect(turning.roll).toBeGreaterThan(0.02);
		const after = drive(turning, gas, 120);
		expect(Math.abs(after.roll)).toBeLessThan(1e-4);
	});

	it('pitches nose up pulling away and nose down under the brake, within its cap', () => {
		const peak = { roll: 0, pitch: 0 };
		const pulling = drive(board(0), gas, 20, peak);
		expect(pulling.pitch).toBeLessThan(0);
		const braking = drive(drive(pulling, gas, 200), { ...STILL, forward: -1 }, 10, peak);
		expect(braking.pitch).toBeGreaterThan(0);
		expect(peak.pitch).toBeLessThanOrEqual(DRIVE.classes.car.lean.pitch);
	});

	it('is the same from the same steps: no clock, no dice', () => {
		const a = drive(board(0), { ...gas, right: 0.6 }, 200);
		const b = drive(board(0), { ...gas, right: 0.6 }, 200);
		expect([a.roll, a.pitch]).toEqual([b.roll, b.pitch]);
	});
});
