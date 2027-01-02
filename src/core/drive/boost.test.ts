// Flooring it (#1393), as `?gasbutton=off` still has it (#3294; gasButton.test.ts is what
// ships): the sprint input held while driving pulls harder and runs faster, eases back when let go, and a boosted crash keeps #1343's rules.
import { describe, expect, it } from 'vitest';
import { box, type Box } from '../collision/proxy';
import type { Placement } from '../city/dressing';
import { createPilot, PILOT, stepPilot, type FootIntent } from '../onfoot/pilot';
import { STEP_MS } from '../loop';
import type { FootSurroundings } from '../onfoot/exit';
import { idleVoice } from '../audio/drive';
import { exhaustRate } from '../smoke/carExhaust';
import { CAR_CLIP } from './clip';
import {
	boardCar,
	boosted,
	DRIVE,
	drivableCars,
	forwardSpeed,
	STILL,
	stepDrive,
	type Drive,
	type DriveEvent,
	type DriveTuning
} from './drive';

const street: Box = box({ x: 0, y: -1, z: 0 }, { x: 2000, y: 1, z: 2000 });
const open: FootSurroundings = { near: () => [street] };
const place = (item: Placement['item']): Placement => ({
	item,
	x: 0,
	y: 0,
	z: 0,
	yaw: 0,
	scale: 1,
	prop: 0
});
const cars = drivableCars([
	place('rivercars/hatch'),
	place('rivercars/sedan'),
	place('rivercars/van')
]);
const OLD: DriveTuning = { ...DRIVE, gasButton: false };
const gas: FootIntent = { ...STILL, forward: 1 };
const floored: FootIntent = { ...gas, sprint: true };
const board = (id = 0): Drive => boardCar({ car: cars[id]!, runs: true }, []);

function drive(d: Drive, intent: FootIntent, seconds: number, world = open) {
	const events: DriveEvent[] = [];
	for (let t = 0; t < seconds * 1000; t += STEP_MS) {
		const s = stepDrive(d, cars[d.id]!, intent, world, STEP_MS, OLD);
		d = s.drive;
		events.push(s.event);
	}
	return { d, events };
}

describe('flooring it on the sprint input (#1393)', () => {
	it('names a burst that raises every car’s top speed and keeps the van the slowest', () => {
		expect(DRIVE.boost.top).toBeGreaterThan(1);
		expect(DRIVE.boost.accel).toBeGreaterThan(1);
		const tops = (['car', 'sedan', 'van'] as const).map((c) => boosted(DRIVE.classes[c], 1).top);
		expect(tops[0]).toBeGreaterThan(tops[1]!);
		expect(tops[1]).toBeGreaterThan(tops[2]!);
		expect(tops[2]).toBe(Math.min(...tops));
	});

	it('raises the acceleration and the top speed while held', () => {
		for (const id of [0, 1, 2]) {
			const k = DRIVE.classes[cars[id]!.cls];
			// A second from rest: further and faster under boost.
			const plain = drive(board(id), gas, 1).d;
			const hard = drive(board(id), floored, 1).d;
			expect(forwardSpeed(hard)).toBeGreaterThan(forwardSpeed(plain) * 1.3);
			expect(hard.boost).toBe(1);
			expect(plain.boost).toBe(0);
			// Long enough to top out: past the car's own top, to the boosted one.
			const flat = drive(board(id), gas, 12).d;
			const red = drive(board(id), floored, 12).d;
			expect(forwardSpeed(flat)).toBeCloseTo(k.top, 1);
			expect(forwardSpeed(red)).toBeCloseTo(boosted(k, 1).top, 1);
		}
	});

	it('revs as it kicks in, and smokes more', () => {
		const cruising = drive(board(), gas, 4).d;
		const kick = stepDrive(cruising, cars[0]!, floored, open, STEP_MS, OLD);
		expect(kick.event.rev).toBe(true);
		expect(drive(kick.drive, floored, 0.5).events.some((e) => e.rev)).toBe(false);
		expect(exhaustRate('car', 1, 1)).toBeGreaterThan(exhaustRate('car', 1, 0));
	});

	it('eases back to normal when let go, and never boosts off the throttle', () => {
		const red = drive(board(), floored, 12).d;
		const k = DRIVE.classes.car;
		// Let go: the boost dies within a second, and the car rolls back down, not braked.
		const after = drive(red, gas, 0.1).d;
		expect(after.boost).toBeLessThan(1);
		expect(after.boost).toBeGreaterThan(0);
		expect(forwardSpeed(after)).toBeGreaterThan(boosted(k, 1).top - 1);
		const settled = drive(red, gas, 6).d;
		expect(settled.boost).toBe(0);
		expect(forwardSpeed(settled)).toBeCloseTo(k.top, 1);
		// Sprint held with no throttle, or in reverse: nothing.
		expect(drive(board(), { ...STILL, sprint: true }, 1).d.boost).toBe(0);
		expect(drive(board(), { ...STILL, forward: -1, sprint: true }, 1).d.boost).toBe(0);
		// A dead car, or from the passenger's seat: nothing.
		expect(drive({ ...board(), dead: true }, floored, 1).d.boost).toBe(0);
		expect(drive({ ...board(), seat: 'passenger' }, floored, 1).d.boost).toBe(0);
	});

	it('crashes boosted by #1343’s rules: a bump, harm past the crash speed, glass, no tunnelling', () => {
		// A wall across the street 60 m ahead.
		const wall = box({ x: 0, y: 3, z: 61 }, { x: 50, y: 3, z: 1 });
		const world: FootSurroundings = { near: () => [street, wall] };
		const { d, events } = drive(board(), floored, 6, world);
		const bumps = events.filter((e) => e.bump !== undefined);
		expect(bumps.length).toBeGreaterThan(0);
		const hard = Math.max(...bumps.map((e) => e.bump!));
		expect(hard).toBeGreaterThan(DRIVE.classes.car.top);
		// Harmed by the crash rule (DriveTuning crash, CAR_CLIP.crashSpan since #4576), and the glass there broken once.
		const t = DRIVE;
		expect(d.health).toBeCloseTo(t.classes.car.health - (hard - t.crash) / CAR_CLIP.crashSpan, 5);
		expect(events.filter((e) => e.ram).length).toBe(1);
		// Its nose never passed the wall's face.
		expect(d.z + cars[0]!.hd).toBeLessThanOrEqual(60 + 0.05);
	});

	it('pushes the engine loop into the red by the record’s boost', () => {
		const top = DRIVE.classes.car.top;
		const flat = idleVoice('car', top, top, true, 0)!;
		const red = idleVoice('car', boosted(DRIVE.classes.car, 1).top, top, true, 1)!;
		expect(red.rate).toBeGreaterThan(flat.rate);
		expect(red.gain).toBeGreaterThan(flat.gain);
		// The voice reads the boost it is given, nothing else: the same speed, louder and higher.
		const half = idleVoice('car', top, top, true, 0.5)!;
		expect(half.rate).toBeGreaterThan(flat.rate);
		expect(half.rate).toBeLessThan(red.rate);
		expect(idleVoice('car', top, top, false, 1)).toBeNull();
	});
});

describe('on foot, sprint is unchanged (#1393)', () => {
	it('still runs at the pilot’s sprint', () => {
		const floor: Box[] = [street];
		let p = createPilot({ x: 0, y: 0, z: 0 }, 0);
		for (let t = 0; t < 3000; t += STEP_MS) p = stepPilot(p, floored, STEP_MS, PILOT, floor).pilot;
		const z0 = p.position.z;
		for (let t = 0; t < 1000; t += STEP_MS) p = stepPilot(p, floored, STEP_MS, PILOT, floor).pilot;
		expect(p.position.z - z0).toBeCloseTo(PILOT.sprint, 0);
	});
});
