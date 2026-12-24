import { describe, expect, it } from 'vitest';
import type { FlightState } from '../flight/model';
import { stepTaxi } from '../gear/landing';
import { box, type Box, type BoxSlope } from '../collision/proxy';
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
	noseBlocked,
	TAKEOFF,
	waitingOnBrakes,
	wheelHeight,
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
		// The pivot rose with its nose (#2507), so the tail clears the street.
		expect(craft.position.y - 3).toBeCloseTo(
			wheelHeight(craft.orientation) - TAKEOFF.rideHeight,
			9
		);
		expect(wheelHeight(craft.orientation)).toBeGreaterThan(3.4);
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

describe('the nose on its wheels (#2507)', () => {
	const up = { ...idle, throttle: 1 };
	/** Rolled to a few steps into its rotation: nose part up, still on its wheels. */
	function rotating() {
		let craft: FlightState = {
			position: { x: 0, y: TAKEOFF.rideHeight, z: 0 },
			orientation: levelAt(0.4),
			speed: 64
		};
		for (let i = 0; i < 8; i++) {
			const r = stepRoll(craft, { rolling: true, throttle: 0 }, up, 1000 / 60, open);
			expect(r.airborne).toBe(false);
			craft = r.craft;
		}
		expect(wheelHeight(craft.orientation)).toBeGreaterThan(TAKEOFF.rideHeight + 0.1);
		return craft;
	}
	/** Every step's pivot sits on its wheels' height, coming down gently to level at the ride height. */
	function settles(step: (craft: FlightState) => FlightState) {
		let craft = rotating();
		for (let i = 0; i < 20; i++) {
			const next = step(craft);
			expect(next.position.y).toBeCloseTo(wheelHeight(next.orientation), 9);
			expect(craft.position.y - next.position.y).toBeLessThan(0.08);
			craft = next;
		}
		expect(craft.position.y).toBeCloseTo(TAKEOFF.rideHeight, 9);
		expect(craft.orientation).toEqual(levelAt(headingOn(craft.orientation)));
	}

	it('comes back down when the throttle is cut mid-rotation, at a wall, and on its brakes', () => {
		settles((c) => stepTaxi(c, { ...idle, throttle: 0 }, 1000 / 60, open).craft);
		settles((c) => stepRoll(c, { rolling: true, throttle: 0 }, up, 1000 / 60, () => true).craft);
		settles((c) => stepRoll(c, parkedWheels(), idle, 1000 / 60, open).craft);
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

	it('takes a box cut to a slope for what is left of it, not for the box round it (#2931)', () => {
		// A deck 1 m thick, rising 1 in 10 along +x through the origin, in a box 60 m long and 7 m tall.
		const l = Math.hypot(0.1, 1);
		const n = { x: -0.1 / l, y: 1 / l, z: 0 };
		const deck = {
			center: { x: 0, y: 0, z: 0 },
			half: { x: 30, y: 3.5, z: 20 },
			orientation: { x: 0, y: 0, z: 0, w: 1 },
			cuts: [
				{ normal: n, offset: 0 },
				{ normal: { x: -n.x, y: -n.y, z: 0 }, offset: 1 }
			]
		};
		const blocked = blockedOver([deck], 0);
		expect(blocked(0, 0)).toBe(false);
		expect(blocked(-20, 0)).toBe(false);
		expect(blocked(7, 0)).toBe(false);
		// Far enough up it, the deck itself stands over a kerb's height.
		expect(blocked(20, 0)).toBe(true);
		expect(blocked(20, 25)).toBe(false);
	});

	describe('takes a slanted roof for its slant, not for the box round it (#2960)', () => {
		/** 60 m by 60 m, 20 m up at its high end and 14 m at its low one, turned `yaw` about +y. */
		const roof = (slope: BoxSlope | undefined, yaw = 0): Box => ({
			...box({ x: 100, y: 10, z: 50 }, { x: 30, y: 10, z: 30 }),
			orientation: levelAt(yaw),
			...(slope ? { slope } : {})
		});
		for (const axis of ['x', 'z'] as const)
			for (const sign of [-1, 1] as const)
				for (const yaw of [0, Math.PI / 2, 0.5]) {
					it(`falling to ${sign < 0 ? '-' : '+'}${axis}, turned ${yaw.toFixed(2)}`, () => {
						const b = roof({ axis, sign, drop: 6 }, yaw);
						/** `d` m down the slant from the roof's middle, `side` m across it. */
						const at = (d: number, side = 0) => {
							const v = { x: side, y: 0, z: side, [axis]: d * sign };
							const w = rotateVector(b.orientation, v);
							return [b.center.x + w.x, b.center.z + w.z] as const;
						};
						// Stood at the middle, 17 m up: a kerb's height is 15 m up the slant.
						const blocked = blockedOver([b], 17);
						for (const side of [-20, 0, 20]) {
							expect(blocked(...at(0, side))).toBe(false);
							expect(blocked(...at(25, side))).toBe(false);
							expect(blocked(...at(-14, side))).toBe(false);
							expect(blocked(...at(-16, side))).toBe(true);
						}
						expect(blocked(...at(-31))).toBe(false);
						// From the street, all of it is a wall.
						for (const d of [-29, 0, 29]) expect(blockedOver([b], 0)(...at(d))).toBe(true);
					});
				}

		it('the slant the wheels stand on is their ground, however high it climbs', () => {
			const b = roof({ axis: 'x', sign: 1, drop: 18 });
			const mid = { x: 100, z: 50 };
			expect(blockedOver([b], 11)(80, 50)).toBe(true);
			expect(blockedOver([b], 11, TAKEOFF, mid)(80, 50)).toBe(false);
			// Not from beside it, nor from the street under its slant, nor for a flat roof.
			expect(blockedOver([b], 11, TAKEOFF, { x: 140, z: 50 })(80, 50)).toBe(true);
			expect(blockedOver([b], 0, TAKEOFF, mid)(80, 50)).toBe(true);
			expect(blockedOver([roof(undefined)], 11, TAKEOFF, mid)(80, 50)).toBe(true);
			// Another slant beside it is still a wall.
			const next: Box = { ...b, center: { ...b.center, x: 40 } };
			expect(blockedOver([b, next], 11, TAKEOFF, mid)(20, 50)).toBe(true);
		});

		it('and a flat roof, or one with no drop, as before', () => {
			for (const b of [roof(undefined), roof({ axis: 'x', sign: 1, drop: 0 })]) {
				expect(blockedOver([b], 18)(100, 50)).toBe(true);
				expect(blockedOver([b], 18.6)(100, 50)).toBe(false);
				expect(blockedOver([b], 20)(100, 50)).toBe(false);
			}
		});
	});

	it('meets a wall thinner than its step, however fast it rolls (#2931)', () => {
		const wall = (_x: number, z: number) => z > 10 && z < 11;
		const craft = { position: { x: 0, y: 0, z: 0 }, orientation: levelAt(0), speed: 300 };
		expect(wall(0, 12)).toBe(false);
		expect(noseBlocked(craft, wall)(0, 12)).toBe(true);
		expect(noseBlocked(craft, wall)(0, 9.5)).toBe(false);
	});

	it('meets a wall its nose has swung out past (#2943)', () => {
		const wall = (_x: number, z: number) => z > 4 && z < 5;
		const craft = { position: { x: 0, y: 0, z: 0 }, orientation: levelAt(0), speed: 0 };
		expect(wall(0, 7.01)).toBe(false);
		expect(noseBlocked(craft, wall)(0, 7.01)).toBe(true);
		// Turned along the wall, its way is clear.
		expect(noseBlocked(craft, wall)(7.01, 0)).toBe(false);
	});

	it('rolls out from under what stands over its pivot, but not on into a wall (#2943)', () => {
		const overhang = (_x: number, z: number) => Math.abs(z) < 2;
		const craft = { position: { x: 0, y: 0, z: 0 }, orientation: levelAt(0), speed: 0 };
		expect(noseBlocked(craft, overhang)(0, 7.01)).toBe(false);
		const both = (x: number, z: number) => overhang(x, z) || (z > 4 && z < 5);
		expect(noseBlocked(craft, both)(0, 7.01)).toBe(true);
	});

	it('rolls clear down the heading it picks, on a seeded sample of cities', () => {
		for (const seed of [1, 7]) expect(checkSpareRunways(seed, 3)).toBeGreaterThan(0);
	}, 60_000);
});
