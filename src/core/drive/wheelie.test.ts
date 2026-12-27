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
import { CYCLONE_AXLES, launched, launches, reared, WHEELIE } from './wheelie';
import { fallStep, goingOver, lies, LYING, wipeout } from './wipeout';
import { PILOT, createPilot } from '../onfoot/pilot';
import { slideCars } from './impact';

const { front } = WHEELIE;

const street: Box = box({ x: 0, y: -1, z: 0 }, { x: 4000, y: 1, z: 4000 });
const ON: DriveTuning = { ...DRIVE, wheelie: WHEELIE };
const bike = cycloneAt(0, { x: 0, y: 0, z: 0 }, 0);
const hatch: ParkedCar = { ...bike, cls: 'car', hw: 0.9, hd: 2, h: 1.4 };
const PULL: FootIntent = { ...GAS, forward: -1 };
/** Eased off to where the stick only holds the wheel up. */
const HOLD: FootIntent = { ...GAS, forward: -(BRAKE_OVER + (1 - BRAKE_OVER) * front.hold) };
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
/** At speed with the front wheel up in the balance. */
function wheelUp(): Drive {
	const { d } = ride(fast, PULL, 0.75);
	expect(d.wheelie ?? 0).toBeGreaterThan(front.low);
	expect(d.wheelie ?? 0).toBeLessThan(front.high);
	return d;
}
/** Somebody on the keys: S down under `low`, up over `high`, `late` steps after they see it. */
function keys(d: Drive, seconds: number, low: number, high: number, late: number) {
	const angles = [d.wheelie ?? 0];
	let pulls = false;
	for (let i = 0; i < seconds * 60; i++) {
		const seen = angles[Math.max(0, angles.length - 1 - late)]!;
		pulls = pulls ? seen < high : seen < low;
		d = ride(d, pulls ? PULL : GAS, 1 / 60).d;
		angles.push(d.wheelie ?? 0);
	}
	return angles;
}

describe('the Cyclone’s wheelie (#3235, #3378)', () => {
	it('fast enough with the button held, pulling back lifts the front wheel and it keeps going', () => {
		expect(forwardSpeed(fast)).toBeGreaterThan(front.from);
		expect(fast).not.toHaveProperty('wheelie');
		const { d, angles } = ride(fast, PULL, 0.75);
		expect(d.wheelie ?? 0).toBeGreaterThan(front.low);
		angles.slice(1).forEach((a, i) => expect(a).toBeGreaterThan(angles[i]!));
		// The held button is still the throttle: it rides exactly as with the stick let go.
		const level = ride(fast, GAS, 0.75).d;
		expect([d.x, d.z, d.vz]).toEqual([level.x, level.z, level.vz]);
	});

	it('not at all for a thumb steering a little low, and slower for a lighter pull', () => {
		const at = (forward: number) => ride(fast, { ...GAS, forward }, 0.4).d.wheelie ?? 0;
		expect(at(-BRAKE_OVER + 0.05)).toBe(0);
		expect(at(-0.7)).toBeGreaterThan(0.05);
		expect(at(-1)).toBeGreaterThan(at(-0.7) * 1.5);
	});

	it('eased off, it stays up for as long as they like: nothing runs out', () => {
		const { angles } = ride(wheelUp(), HOLD, 60);
		expect(Math.min(...angles)).toBeGreaterThan(front.low);
		expect(Math.max(...angles)).toBeLessThan(front.high);
	});

	it('the balance is broad: a sloppy stick either side of it, turned over every second, keeps it up', () => {
		let d = wheelUp();
		for (let s = 0; s < 40; s++) {
			d = ride(d, { ...HOLD, forward: HOLD.forward + (s % 2 ? 0.12 : -0.12) }, 1).d;
			expect(d.wheelie ?? 0, `${s} s`).toBeGreaterThan(front.low);
			expect(d.wheelie ?? 0, `${s} s`).toBeLessThan(front.high);
		}
	});

	it('on the keys, taps keep it up, by somebody a third of a second late too', () => {
		for (const late of [0, 20]) {
			const angles = keys(wheelUp(), 60, 0.6, 0.75, late);
			expect(Math.min(...angles), `${late} late`).toBeGreaterThan(front.low * 0.9);
			expect(Math.max(...angles), `${late} late`).toBeLessThan(front.lost);
		}
	});

	it('leant back past the balance, letting go brings it down into it again', () => {
		const leant = { ...fast, wheelie: (front.high + front.lost) / 2 };
		const { d, angles } = ride(leant, GAS, 1);
		angles.slice(1).forEach((a, i) => expect(a).toBeLessThan(angles[i]!));
		expect(d.wheelie ?? 0).toBeLessThan(front.high);
		expect(d.wheelie ?? 0).toBeGreaterThan(front.low);
	});

	it('held back all the way it goes over, not at once, and past the last of it nothing helps', () => {
		const { angles } = ride(fast, PULL, 4);
		const [lost, over] = [front.lost, front.over].map((by) => angles.findIndex((a) => a >= by));
		expect(lost! / 60).toBeGreaterThan(1.3);
		expect(lost! / 60).toBeLessThan(2.5);
		expect(over! - lost!).toBeGreaterThan(3);
		expect(Math.max(...angles)).toBe(front.over);
		const gone = { ...fast, wheelie: front.lost + 0.01 };
		for (const hands of [GAS, STILL, BRAKE])
			expect(ride(gone, hands, 0.5).d.wheelie).toBe(front.over);
	});

	it('comes up only once it is fast enough, held back from a standstill', () => {
		let d = board();
		for (let i = 0; i < 110; i++) {
			const before = forwardSpeed(d);
			d = ride(d, PULL, 1 / 60).d;
			if (forwardSpeed(d) < WHEELIE.front.from) expect(d.wheelie ?? 0, `${before} m/s`).toBe(0);
		}
		// The button held is the throttle, so it does get there.
		expect(d.wheelie ?? 0).toBeGreaterThan(front.low);
	});

	it('the stick let go, it hangs a while and comes down; the button let go, it comes down now', () => {
		const up = wheelUp();
		const [hung, dropped] = [GAS, STILL].map((hands) => {
			const { d, angles } = ride(up, hands, 8);
			expect(d).not.toHaveProperty('wheelie');
			let was = up.wheelie!;
			for (const a of angles) {
				expect(a).toBeLessThanOrEqual(was);
				expect(was - a).toBeLessThan(0.1);
				was = a;
			}
			return angles.findIndex((a) => a === 0) / 60;
		});
		expect(hung).toBeGreaterThan(2);
		expect(dropped).toBeLessThan(2);
		expect(dropped).toBeGreaterThan(0.3);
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
		const { d } = ride(up, HOLD, 3, { boxes: [street, wall] });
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

describe('thrown up, and thrown off (#3378)', () => {
	it('is thrown up only on the road with the front wheel up, and stops under what is over it', () => {
		const up = wheelUp();
		expect(launches(up, WHEELIE)).toBe(true);
		expect(launches(up, undefined)).toBe(false);
		expect(launches(fast, WHEELIE)).toBe(false);
		expect(launches({ ...up, air: true }, WHEELIE)).toBe(false);
		expect(launches({ ...up, wheelie: -0.1 }, WHEELIE)).toBe(false);
		const deck = box({ x: 0, y: 7, z: 0 }, { x: 4000, y: 1, z: 4000 });
		let d: Drive = launched(up, WHEELIE);
		let top = 0;
		for (let i = 0; i < 120; i++) {
			d = ride(d, STILL, 1 / 60, { boxes: [street, deck] }).d;
			top = Math.max(top, d.y);
		}
		expect(top).toBeCloseTo(6 - CYCLONE_SIZE.h, 2);
		expect(d.y).toBe(0);
		expect(d).not.toHaveProperty('air');
	});

	it('it goes from its tail to its side without a jump, and a shove later leaves it there', () => {
		const off = wipeout(
			{ ...fast, wheelie: front.over },
			bike,
			{ near: () => [street] },
			createPilot({ x: 0, y: 0, z: 0 }, 0),
			PILOT,
			0,
			WHEELIE
		)!;
		let tilt = off.car.tilt!;
		expect(tilt.lift).toBeCloseTo(reared({ x: 0, y: 0, z: 0, w: 1 }, front.over).shift.y, 9);
		for (let i = 0; i < 60; i++) {
			const next = fallStep(tilt, 1 / 60);
			expect(next.roll).toBeGreaterThanOrEqual(tilt.roll);
			expect(Math.abs(next.pitch - tilt.pitch)).toBeLessThan(0.4);
			tilt = next;
		}
		expect(tilt).toEqual({ pitch: 0, ...LYING });
		expect(lies(tilt) && !goingOver(tilt)).toBe(true);
		const shoved = { ...off.car, tilt, vx: 3, vz: 0, spin: 0 };
		const [after] = slideCars([shoved], [bike], { near: () => [street] }, null, STEP_MS)!;
		expect(after!.x).toBeGreaterThan(shoved.x);
		expect(after!.tilt).toEqual(tilt);
	});

	it('with no room beside it nobody comes off', () => {
		const wall = (x: number) => box({ x, y: 5, z: 0 }, { x: 1, y: 10, z: 4000 });
		const world = { near: () => [street, wall(-1.3), wall(1.3)] };
		const blocked = {
			near: () => [
				...world.near(),
				box({ x: 0, y: 5, z: 3 }, { x: 5, y: 10, z: 1 }),
				box({ x: 0, y: 5, z: -3 }, { x: 5, y: 10, z: 1 })
			]
		};
		const d = { ...board(), wheelie: front.over };
		const pilot = createPilot({ x: 0, y: 0, z: 0 }, 0);
		expect(wipeout(d, bike, blocked, pilot, PILOT, 0, WHEELIE)).toBeNull();
	});
});
