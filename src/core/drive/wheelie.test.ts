// The Cyclone's wheelie (#3235): fast enough, the button held, pulling back
// lifts the front wheel; braking hard, the back one goes light.
import { describe, expect, it } from 'vitest';
import { box, type Box } from '../collision/proxy';
import { STEP_MS } from '../loop';
import { add, rotateVector, type Quat } from '../math';
import type { FootIntent } from '../onfoot/pilot';
import { createArmour, walkedTo, walkerOf } from './armour';
import { CYCLONE_SIZE, cycloneAt } from './cyclone';
import {
	boardCar,
	bodyBetween,
	bodyTilt,
	BRAKE_OVER,
	DRIVE,
	forwardSpeed,
	STILL,
	stepDrive,
	type Drive,
	type DriveTuning,
	type ParkedCar
} from './drive';
import { GAS } from './gasButton.checks';
import { CYCLONE_AXLES, reared, WHEELIE } from './wheelie';

const street: Box = box({ x: 0, y: -1, z: 0 }, { x: 4000, y: 1, z: 4000 });
const ON: DriveTuning = { ...DRIVE, wheelie: WHEELIE };
const bike = cycloneAt(0, { x: 0, y: 0, z: 0 }, 0);
const hatch: ParkedCar = { ...bike, cls: 'car', hw: 0.9, hd: 2, h: 1.4 };
const PULL: FootIntent = { ...GAS, forward: -1 };
const BRAKE: FootIntent = { ...STILL, forward: -1 };

const board = (car: ParkedCar = bike) => boardCar({ car, runs: true }, []);
/** `seconds` of `intent`, and the wheel's angle after each step. */
function ride(
	d: Drive,
	intent: FootIntent,
	seconds: number,
	{ t = ON, car = bike, boxes = [street] }: { t?: DriveTuning; car?: ParkedCar; boxes?: Box[] } = {}
) {
	const angles: number[] = [];
	for (let i = 0; i < Math.round(seconds * 60); i++) {
		d = stepDrive(d, car, intent, { near: () => boxes }, STEP_MS, t).drive;
		angles.push(d.wheelie ?? 0);
	}
	return { d, angles };
}
const fast = ride(board(), GAS, 2).d;
/** At speed with the front wheel all the way up. */
function wheelUp(): Drive {
	const { d } = ride(fast, PULL, 1);
	expect(d.wheelie ?? 0).toBeGreaterThan(WHEELIE.front.most * 0.9);
	return d;
}

describe('the Cyclone’s wheelie (#3235)', () => {
	it('fast enough with the button held, pulling back lifts the front wheel and it keeps going', () => {
		expect(forwardSpeed(fast)).toBeGreaterThan(WHEELIE.front.from);
		expect(fast).not.toHaveProperty('wheelie');
		const { d, angles } = ride(fast, PULL, 1);
		expect(d.wheelie ?? 0).toBeCloseTo(WHEELIE.front.most, 2);
		// Always rising, never past its most.
		angles.slice(1).forEach((a, i) => expect(a).toBeGreaterThanOrEqual(angles[i]!));
		expect(Math.max(...angles)).toBeLessThanOrEqual(WHEELIE.front.most);
		// The held button is still the throttle: it rides exactly as with the stick let go.
		const level = ride(fast, GAS, 1).d;
		expect([d.x, d.z, d.vz]).toEqual([level.x, level.z, level.vz]);
	});

	it('as far as it is pulled, and not at all for a thumb steering a little low', () => {
		const at = (forward: number) => ride(fast, { ...GAS, forward }, 1).d.wheelie ?? 0;
		expect(at(-BRAKE_OVER + 0.05)).toBe(0);
		const half = at(-(1 + BRAKE_OVER) / 2);
		expect(half).toBeCloseTo(WHEELIE.front.most / 2, 2);
		expect(at(-1)).toBeGreaterThan(half);
	});

	it('comes up only once it is fast enough, held back from a standstill', () => {
		let d = board();
		for (let i = 0; i < 120; i++) {
			const before = forwardSpeed(d);
			d = ride(d, PULL, 1 / 60).d;
			if (forwardSpeed(d) < WHEELIE.front.from) expect(d.wheelie ?? 0, `${before} m/s`).toBe(0);
		}
		// The button held is the throttle, so it does get there.
		expect(d.wheelie ?? 0).toBeGreaterThan(WHEELIE.front.most / 2);
	});

	it('either let go, the wheel comes down smoothly and leaves nothing on the record', () => {
		const up = wheelUp();
		for (const hands of [GAS, STILL]) {
			const { d, angles } = ride(up, hands, 3);
			expect(d).not.toHaveProperty('wheelie');
			let was = up.wheelie!;
			for (const a of angles) {
				expect(a).toBeLessThanOrEqual(was);
				expect(was - a).toBeLessThan(WHEELIE.front.most * 0.1);
				was = a;
			}
			// Not dropped: some of it is still up after a third of a second.
			expect(angles[19]).toBeGreaterThan(WHEELIE.front.most * 0.1);
		}
	});

	it('off the button pulling back brakes: the back wheel goes light, and is down once it has stopped', () => {
		const { d, angles } = ride(fast, BRAKE, 0.5);
		expect(forwardSpeed(d)).toBeLessThan(forwardSpeed(fast) - 10);
		expect(d.wheelie ?? 0).toBeLessThan(-WHEELIE.back.most * 0.8);
		expect(Math.min(...angles)).toBeGreaterThanOrEqual(-WHEELIE.back.most);
		const stopped = ride(d, BRAKE, 4).d;
		expect(forwardSpeed(stopped)).toBeLessThan(0);
		expect(stopped).not.toHaveProperty('wheelie');
		// A light touch of the brake lifts nothing.
		expect(ride(fast, { ...STILL, forward: -0.3 }, 0.5).d).not.toHaveProperty('wheelie');
	});

	it('a wall brings the front wheel down', () => {
		const up = wheelUp();
		const wall = box({ x: 0, y: 5, z: up.z + 20 }, { x: 40, y: 10, z: 1 });
		const { d } = ride(up, PULL, 2, { boxes: [street, wall] });
		expect(forwardSpeed(d)).toBeLessThan(WHEELIE.front.keep);
		expect(d.wheelie ?? 0).toBeLessThan(0.05);
	});

	it('is nobody’s with no engine under them, or off the ground', () => {
		const up = wheelUp();
		const [dry, flying] = [{ dry: true as const }, { air: true as const, y: 60 }].map(
			(off) => ride({ ...up, ...off }, PULL, 1).d.wheelie ?? 0
		);
		// Dry, the same hands are only the brake.
		expect(dry).toBeLessThanOrEqual(0);
		expect(flying).toBeLessThan(0.02);
	});

	it('is the Cyclone’s alone, and nothing with the toggle off', () => {
		wheelUp();
		const car = ride(board(hatch), GAS, 3, { car: hatch }).d;
		for (const hands of [PULL, BRAKE])
			expect(ride(car, hands, 1, { car: hatch }).d).toEqual(
				ride(car, hands, 1, { car: hatch, t: DRIVE }).d
			);
		const off = ride(fast, PULL, 1, { t: DRIVE });
		expect(off.d).not.toHaveProperty('wheelie');
		// As it was: the brake wins over the button.
		expect(forwardSpeed(off.d)).toBeLessThan(forwardSpeed(fast) - 10);
	});

	it('is drawn between steps, and gone once its rider walks it in armour', () => {
		const [a, b] = [
			{ ...fast, wheelie: 0.1 },
			{ ...fast, wheelie: 0.3 }
		];
		expect(bodyBetween(a, b, 0.5).wheelie).toBeCloseTo(0.2, 9);
		expect(bodyBetween(fast, b, 0.5).wheelie).toBeCloseTo(0.15, 9);
		expect(bodyBetween(a, fast, 0.5).wheelie).toBeCloseTo(0.05, 9);
		expect(bodyBetween(fast, fast, 0.5)).not.toHaveProperty('wheelie');
		expect(bodyTilt(b, CYCLONE_SIZE).wheelie).toBe(0.3);
		expect(bodyTilt(fast, CYCLONE_SIZE)).not.toHaveProperty('wheelie');
		const armoured = { ...b, armour: { ...createArmour(), up: true, k: 1 } };
		const pilot = walkerOf({ yaw: 0 } as Parameters<typeof walkerOf>[0], armoured);
		expect(walkedTo(armoured, pilot, STEP_MS, true).drive).not.toHaveProperty('wheelie');
	});
});

describe('the bike with a wheel up', () => {
	const about = (x: number, y: number, z: number, angle: number): Quat => {
		const s = Math.sin(angle / 2);
		return { x: x * s, y: y * s, z: z * s, w: Math.cos(angle / 2) };
	};
	it('turns about the axle of the wheel that stays down, leant over too', () => {
		const { front, rear } = CYCLONE_AXLES;
		const at = ({ up, ahead }: typeof front | typeof rear) => ({ x: 0, y: up, z: ahead });
		for (const lean of [about(0, 1, 0, 1.1), about(0, 0, 1, -0.5)])
			for (const [angle, stays, lifts] of [
				[0.5, rear, front],
				[-0.12, front, rear]
			] as const) {
				const { turn, shift } = reared(lean, angle);
				const [still, was] = [
					add(rotateVector(turn, at(stays)), shift),
					rotateVector(lean, at(stays))
				];
				for (const k of ['x', 'y', 'z'] as const) expect(still[k]).toBeCloseTo(was[k], 9);
				const [up, down] = [
					add(rotateVector(turn, at(lifts)), shift),
					rotateVector(lean, at(lifts))
				];
				expect(up.y).toBeGreaterThan(down.y + 0.1);
			}
	});
});
