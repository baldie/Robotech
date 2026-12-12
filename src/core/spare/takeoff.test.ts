import { describe, expect, it } from 'vitest';
import type { InputIntent } from '../input/intent';
import { checkSpareRunways } from './runway.checks';
import { rotateVector } from '../math';
import {
	headingOn,
	levelAt,
	parkedWheels,
	pickTakeoffHint,
	runwayHeading,
	stepRoll,
	blockedOver,
	TAKEOFF,
	waitingOnBrakes,
	wantsGo,
	type Wheels
} from './takeoff';

const idle: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false };
const open = () => false;
const boarded: Wheels = { rolling: false, throttle: 0.5 };

describe('the spare on its wheels (#674)', () => {
	it('points its nose down the longest clear run of street from the bay', () => {
		// A wall 100 m to +z, 200 m to +x, 50 m to -z, and the street open to -x.
		const wall = (x: number, z: number) => z > 100 || x > 200 || z < -50;
		expect(runwayHeading({ x: 0, z: 0 }, wall)).toBeCloseTo(-Math.PI / 2, 9);
		// Its wings' span must be clear too: a kerb-side building 5 m off the -x line closes it.
		const narrow = (x: number, z: number) => wall(x, z) || (x < -20 && Math.abs(z - 5) < 2);
		expect(runwayHeading({ x: 0, z: 0 }, narrow)).toBeCloseTo(Math.PI / 2, 9);
	});

	it('waits on its brakes until the pilot in it asks to go', () => {
		expect(wantsGo(parkedWheels(), { ...idle, boost: true })).toBe(false);
		expect(wantsGo(boarded, idle)).toBe(false);
		expect(wantsGo(boarded, { ...idle, throttle: 0.4 })).toBe(false);
		expect(wantsGo(boarded, { ...idle, throttle: 0.6 })).toBe(true);
		expect(wantsGo(boarded, { ...idle, boost: true })).toBe(true);
		expect(wantsGo(boarded, { ...idle, pitch: -0.5 })).toBe(true);
		expect(wantsGo(boarded, { ...idle, yaw: 0.5 })).toBe(true);
		expect(wantsGo(boarded, { ...idle, ground: { turn: 0, strafe: 0.5 } })).toBe(true);
		const craft = { position: { x: 0, y: 3, z: 0 }, orientation: levelAt(0), speed: 0 };
		const held = stepRoll(craft, boarded, idle, 1000 / 60, open);
		expect(held.craft.position).toEqual(craft.position);
		expect(held.wheels.rolling).toBe(false);
	});

	it('rolls once asked, steers on the nosewheel, and rotates at flying speed', () => {
		let craft = { position: { x: 0, y: 3, z: 0 }, orientation: levelAt(0), speed: 0 };
		let wheels = boarded;
		const go = { ...idle, throttle: 0.6 };
		let t = 0;
		for (;;) {
			const r = stepRoll(craft, wheels, t < 0.5 ? go : idle, 1000 / 60, open);
			craft = r.craft;
			wheels = r.wheels;
			t += 1 / 60;
			if (r.airborne) break;
			expect(t).toBeLessThan(10);
		}
		// Let go after the first moment, and it still goes: it is rolling.
		expect(craft.speed).toBeGreaterThanOrEqual(TAKEOFF.rotate);
		expect(t).toBeCloseTo(TAKEOFF.rotate / TAKEOFF.accel, 0);
		expect(craft.position.y).toBe(3);
		const nose = rotateVector(craft.orientation, { x: 0, y: 0, z: 1 });
		expect(nose.y).toBeCloseTo(Math.sin((TAKEOFF.pitch * Math.PI) / 180), 6);
		// The stick turns it, less at speed.
		const slow = stepRoll(
			{ ...craft, orientation: levelAt(0), speed: 1 },
			{ ...wheels, rolling: true },
			{ ...idle, yaw: 1 },
			1000,
			open
		);
		const fast = stepRoll(
			{ ...craft, orientation: levelAt(0), speed: 60 },
			{ ...wheels, rolling: true },
			{ ...idle, yaw: 1 },
			1000,
			open
		);
		expect(headingOn(slow.craft.orientation)).toBeGreaterThan(headingOn(fast.craft.orientation));
		expect(headingOn(fast.craft.orientation)).toBeGreaterThan(0);
	});

	it('stops dead at a wall across its nose', () => {
		const wall = (_x: number, z: number) => z > 20;
		let craft = { position: { x: 0, y: 3, z: 0 }, orientation: levelAt(0), speed: 0 };
		let wheels: Wheels = { rolling: true, throttle: 0.5 };
		for (let i = 0; i < 300; i++) {
			const r = stepRoll(craft, wheels, idle, 1000 / 60, wall);
			craft = r.craft;
			wheels = r.wheels;
			expect(r.airborne).toBe(false);
		}
		expect(craft.position.z).toBeLessThan(20 - 7 + 1);
	});
});

describe('the takeoff line (#769)', () => {
	it('asks only for a pilot aboard whose brakes still hold', () => {
		expect(waitingOnBrakes(null)).toBe(false);
		expect(waitingOnBrakes(parkedWheels())).toBe(false);
		expect(waitingOnBrakes({ rolling: false, throttle: 0.2 })).toBe(true);
		expect(waitingOnBrakes({ rolling: true, throttle: 0.2 })).toBe(false);
	});

	it('is standard, with ?takeoffhint=off as the kill switch', () => {
		expect(pickTakeoffHint('')).toBe(true);
		expect(pickTakeoffHint('?takeoffhint=off')).toBe(false);
		expect(pickTakeoffHint('?takeoffhint=0')).toBe(false);
	});
});

describe('the spare faces a clear street (#792)', () => {
	it('is not blinded by the hold ceiling: a point in the open street is not blocked', () => {
		const ceiling = {
			center: { x: 0, y: 450, z: 0 },
			half: { x: 1000, y: 10, z: 1000 },
			orientation: { x: 0, y: 0, z: 0, w: 1 }
		};
		const wall = {
			center: { x: 100, y: 20, z: 0 },
			half: { x: 5, y: 20, z: 50 },
			orientation: { x: 0, y: 0, z: 0, w: 1 }
		};
		const blocked = blockedOver([ceiling, wall], 0);
		expect(blocked(0, 0)).toBe(false);
		expect(blocked(100, 0)).toBe(true);
		expect(runwayHeading({ x: 0, z: 0 }, blocked)).not.toBeCloseTo(Math.PI / 2, 3);
	});

	it('rolls clear down the heading it picks, on a seeded sample of cities', () => {
		for (const seed of [1, 7]) expect(checkSpareRunways(seed, 3)).toBeGreaterThan(0);
	}, 60_000);
});
