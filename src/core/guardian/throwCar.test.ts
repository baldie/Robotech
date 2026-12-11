/**
 * Picking up a car and throwing it (#702): the offer, the phases, the cancel,
 * the throw's arc, and what a car in the air strikes and where it comes down.
 */
import { describe, expect, it } from 'vitest';
import type { Placement } from '../city/dressing';
import { itemSize } from '../city/kits';
import { box } from '../collision/proxy';
import type { InputIntent } from '../input/intent';
import {
	carToLift,
	defaultThrowTuning,
	flightAt,
	framePoint,
	liftedCar,
	liftHand,
	liftHeld,
	liftPhase,
	pickThrowCar,
	stepLift,
	stepThrown,
	throwVelocity,
	writeCarPose,
	type LiftState,
	type ThrowWorld,
	type ThrownCar
} from './throwCar';

const t = defaultThrowTuning;
const still: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false };
const walking: InputIntent = { ...still, pitch: -1 };
const turning: InputIntent = { ...still, yaw: 1 };
const car = (x: number, z: number, yaw = Math.PI / 2): Placement => ({
	item: 'car4/coupe',
	x,
	y: 0,
	z,
	yaw,
	scale: 1,
	prop: -1
});
const at = { x: 0, y: 7.66, z: 0 };
const ahead = { x: 0, y: 0, z: 1 };

/** Steps a lift `n` times with the same input. */
function run(
	lift: LiftState | null,
	n: number,
	input: Partial<Parameters<typeof stepLift>[1]> = {}
): { lift: LiftState | null; letGo: ReturnType<typeof stepLift>['letGo'] } {
	let letGo: ReturnType<typeof stepLift>['letGo'] = null;
	for (let i = 0; i < n; i++) {
		const out = stepLift(
			lift,
			{ press: null, call: false, firing: false, intent: still, able: true, ...input },
			1000 / 60,
			t
		);
		lift = out.lift;
		letGo ??= out.letGo;
	}
	return { lift, letGo };
}
const steps = (ms: number) => Math.ceil(ms / (1000 / 60)) + 1;
const upMs = t.braceMs + t.gripMs + t.liftMs;

describe('the pick-up offer (#702)', () => {
	it('is off unless Options > Experimental says on', () => {
		expect(pickThrowCar('')).toBe(false);
		expect(pickThrowCar('?throwcar=on')).toBe(true);
		expect(pickThrowCar('?throwcar=off')).toBe(false);
	});

	it('offers a car squarely in front, within reach', () => {
		const cars = [car(0, 6)];
		expect(carToLift(cars, () => false, at, 0, ahead, t)).toBe(0);
	});

	it('not a car beside it (that one is flipped, #704), nor out of reach, nor one taken', () => {
		expect(carToLift([car(6, 3)], () => false, at, 0, ahead, t)).toBeNull();
		expect(carToLift([car(0, 20)], () => false, at, 0, ahead, t)).toBeNull();
		expect(carToLift([car(0, 6)], () => true, at, 0, ahead, t)).toBeNull();
		// Nor one on a deck overhead.
		expect(carToLift([{ ...car(0, 6), y: 8 }], () => false, at, 0, ahead, t)).toBeNull();
	});

	it('of two in front, the one faced more squarely wins', () => {
		const cars = [car(2.5, 6), car(0, 7.5)];
		expect(carToLift(cars, () => false, at, 0, ahead, t)).toBe(1);
	});
});

describe('brace, grip, lift, hold, throw (#702)', () => {
	it('takes a beat to get the car up, kneeling for it first', () => {
		const start = run(null, 1, { press: 0 }).lift!;
		expect(start).toMatchObject({ car: 0, kneel: true });
		expect(liftPhase(start, t)).toBe('brace');
		const gripping = run(start, steps(t.braceMs)).lift!;
		expect(liftPhase(gripping, t)).toBe('grip');
		const rising = run(start, steps(t.braceMs + t.gripMs)).lift!;
		expect(liftPhase(rising, t)).toBe('lift');
		expect(rising.kneel).toBe(false);
		const up = run(start, steps(upMs)).lift!;
		expect(liftHeld(up, t)).toBe(true);
		// Weight over speed: getting it up takes the best part of two seconds.
		expect(upMs).toBeGreaterThanOrEqual(1800);
	});

	it('held, it waits as long as the player does; turning to aim keeps it', () => {
		const up = run(run(null, 1, { press: 0 }).lift, steps(upMs)).lift!;
		const later = run(up, 600, { intent: turning });
		expect(liftHeld(later.lift, t)).toBe(true);
		expect(later.letGo).toBeNull();
	});

	it('the call winds up, lets go at its end, then follows through and is done', () => {
		const up = run(run(null, 1, { press: 0 }).lift, steps(upMs)).lift!;
		const called = run(up, 1, { call: true }).lift!;
		expect(liftPhase(called, t)).toBe('wind');
		const thrown = run(called, steps(t.windMs));
		expect(thrown.letGo).toMatchObject({ thrown: true });
		expect(thrown.lift && liftPhase(thrown.lift, t)).toBe('follow');
		// Moving in the follow-through changes nothing: the car is gone.
		const done = run(thrown.lift, steps(t.followMs), { intent: walking });
		expect(done.lift).toBeNull();
		expect(done.letGo).toBeNull();
	});

	it('the trigger throws it too, once it is up', () => {
		const up = run(run(null, 1, { press: 0 }).lift, steps(upMs)).lift!;
		expect(liftPhase(run(up, 1, { firing: true, call: true }).lift!, t)).toBe('wind');
	});
});

describe('moving cancels it cleanly (#702)', () => {
	it('before the hand closes: nothing happened to the car', () => {
		const bracing = run(run(null, 1, { press: 0 }).lift, 10).lift!;
		const out = run(bracing, 1, { intent: walking });
		expect(out.lift).toBeNull();
		expect(out.letGo).toBeNull();
	});

	it('after: the car is let go where it is, not thrown', () => {
		const rising = run(run(null, 1, { press: 0 }).lift, steps(t.braceMs + t.gripMs + 300)).lift!;
		const out = run(rising, 1, { intent: walking });
		expect(out.lift).toBeNull();
		expect(out.letGo).toMatchObject({ thrown: false });
	});

	it('held, or winding up: let go, never trapped', () => {
		const up = run(run(null, 1, { press: 0 }).lift, steps(upMs)).lift!;
		expect(run(up, 1, { intent: walking })).toMatchObject({
			lift: null,
			letGo: { thrown: false }
		});
		const winding = run(up, 5, { call: true }).lift!;
		expect(run(winding, 1, { intent: walking }).lift).toBeNull();
	});

	it('firing before it is up cancels it; no longer able (a transform) does too', () => {
		const bracing = run(run(null, 1, { press: 0 }).lift, 10).lift!;
		expect(run(bracing, 1, { firing: true }).lift).toBeNull();
		expect(run(bracing, 1, { able: false }).lift).toBeNull();
	});
});

describe('the car in the hand (#702)', () => {
	const p = car(0, 6, 0);
	const [, h] = itemSize(p.item);

	it('sits on the street until gripped, then comes up over the left shoulder', () => {
		const start = run(null, 1, { press: 0 }).lift!;
		expect(liftedCar(start, p, at, 0, ahead, t).centre).toMatchObject({ x: 0, z: 6 });
		const up = run(start, steps(upMs)).lift!;
		const pose = liftedCar(up, p, at, 0, ahead, t);
		const hand = framePoint(at, 0, ahead, t.held);
		expect(pose.centre.y).toBeCloseTo(hand.y + h / 2, 6);
		// Left of the machine (its right is +x facing +z), over its head.
		expect(pose.centre.x).toBeLessThan(0);
		expect(pose.centre.y).toBeGreaterThan(12);
		// Turned crosswise.
		expect(Math.abs(Math.cos(pose.yaw))).toBeLessThan(1e-6);
	});

	it('the hand goes to the car, then holds it from under', () => {
		const start = run(null, 1, { press: 0 }).lift!;
		const brace = liftHand(run(start, steps(t.braceMs - 50)).lift!, p, at, 0, ahead, t);
		expect(brace.target.z).toBeLessThan(6);
		expect(brace.target.y).toBeCloseTo(h, 6);
		const up = run(start, steps(upMs)).lift!;
		const held = liftHand(up, p, at, 0, ahead, t);
		expect(held.amount).toBe(1);
		expect(held.target.y).toBeCloseTo(framePoint(at, 0, ahead, t.held).y, 6);
	});
});

describe('the throw (#702)', () => {
	it('lobs it so its arc passes through the target', () => {
		const from = { x: 0, y: 14, z: 2 };
		const to = { x: 10, y: 6, z: 60 };
		const v = throwVelocity(from, to, t);
		const c: ThrownCar = { car: 0, from, v, at: 0, yaw: 0, spin: 0 };
		const s = Math.hypot(to.x - from.x, to.z - from.z) / t.speed;
		const there = flightAt(c, s * 1000, t).centre;
		expect(there.x).toBeCloseTo(to.x, 4);
		expect(there.y).toBeCloseTo(to.y, 4);
		expect(there.z).toBeCloseTo(to.z, 4);
		// A lob: it rises first.
		expect(v.y).toBeGreaterThan(0);
	});
});

describe('a car in the air (#702)', () => {
	const p = car(0, 0);
	const street = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });
	const floor = (q: { x: number; y: number; z: number }) => (q.y >= 0 ? 0 : -Infinity);
	const world = (foes: ThrowWorld['foes'], walls = [street]): ThrowWorld => ({
		foes,
		floor,
		walls
	});
	/** Flies `c` until it lands or `ms` pass; what it struck, and where it landed. */
	function fly(c: ThrownCar, w: ThrowWorld, ms = 6000) {
		const struck: number[] = [];
		let landed = null;
		for (let now = 1000 / 60; now <= ms; now += 1000 / 60) {
			const out = stepThrown(c, p, now, 1000 / 60, w, t);
			c = out.car;
			if (out.struck) struck.push(out.struck.foe);
			if (out.landed) {
				landed = out.landed;
				break;
			}
		}
		return { c, struck, landed };
	}

	it('strikes the pod it is thrown at, once, and comes down a wreck beside it', () => {
		const from = { x: 0, y: 14, z: 0 };
		const pod = { x: 0, y: 6, z: 50 };
		const c: ThrownCar = { car: 0, from, v: throwVelocity(from, pod, t), at: 0, yaw: 0, spin: 4 };
		const out = fly(c, world([null, pod]));
		expect(out.struck).toEqual([1]);
		expect(out.landed).not.toBeNull();
		expect(out.landed!.flat).toBeLessThan(1);
		// At its feet: struck a hit radius short of its middle, and glanced back off it.
		expect(Math.hypot(out.landed!.centre.x - pod.x, out.landed!.centre.z - pod.z)).toBeLessThan(15);
	});

	it('a miss flies on and lands crushed on the street', () => {
		const from = { x: 0, y: 14, z: 0 };
		const c: ThrownCar = {
			car: 0,
			from,
			v: throwVelocity(from, { x: 0, y: 2, z: 50 }, t),
			at: 0,
			yaw: 0,
			spin: 4
		};
		const out = fly(c, world([{ x: 40, y: 6, z: 50 }]));
		expect(out.struck).toEqual([]);
		const [, h] = itemSize(p.item);
		expect(out.landed!.centre.y).toBeCloseTo((h * out.landed!.flat) / 2, 6);
		expect(out.landed!.flat).toBeLessThan(1);
		expect(out.c.landed).toBe(out.landed);
	});

	it('dropped from low it lands whole; dropped from high, a wreck', () => {
		const [, h] = itemSize(p.item);
		const low: ThrownCar = {
			car: 0,
			from: { x: 0, y: h / 2 + 1.5, z: 0 },
			v: { x: 0, y: 0, z: 0 },
			at: 0,
			yaw: 0,
			spin: 0
		};
		expect(fly(low, world([])).landed!.flat).toBe(1);
		expect(fly({ ...low, from: { x: 0, y: 15, z: 0 } }, world([])).landed!.flat).toBeLessThan(1);
	});

	it('glances off a wall and falls at its foot, on this side', () => {
		const wall = box({ x: 0, y: 20, z: 30 }, { x: 20, y: 20, z: 2 });
		const from = { x: 0, y: 14, z: 0 };
		const c: ThrownCar = {
			car: 0,
			from,
			v: throwVelocity(from, { x: 0, y: 14, z: 60 }, t),
			at: 0,
			yaw: 0,
			spin: 4
		};
		const out = fly(c, world([], [street, wall]));
		expect(out.landed).not.toBeNull();
		expect(out.landed!.centre.z).toBeLessThan(28);
	});
});

describe('drawing it (#702)', () => {
	it('writes the car as it stands when posed as it stands', () => {
		const p = car(3, 4, 0.7);
		const [, h] = itemSize(p.item);
		const m = new Float32Array(16);
		writeCarPose(m, 0, p, {
			centre: { x: 3, y: h / 2, z: 4 },
			yaw: 0.7,
			roll: 0,
			pitch: 0,
			flat: 1
		});
		// Its origin on the street where it stood; its local x along (cos, 0, -sin).
		expect(m[12]).toBeCloseTo(3, 5);
		expect(m[13]).toBeCloseTo(0, 5);
		expect(m[14]).toBeCloseTo(4, 5);
		expect(m[0]).toBeCloseTo(Math.cos(0.7), 5);
		expect(m[2]).toBeCloseTo(-Math.sin(0.7), 5);
		expect(m[5]).toBeCloseTo(1, 5);
	});

	it('a crushed one keeps half its height, its underside on the street', () => {
		const p = car(0, 0, 0);
		const [, h] = itemSize(p.item);
		const m = new Float32Array(16);
		writeCarPose(m, 0, p, {
			centre: { x: 0, y: h / 4, z: 0 },
			yaw: 0,
			roll: 0,
			pitch: 0,
			flat: 0.5
		});
		expect(m[5]).toBeCloseTo(0.5, 5);
		expect(m[13]).toBeCloseTo(0, 5);
	});
});
