/**
 * The car held overhead and pitched (#2843): the pure parts, guardian/carThrow.
 * The pose of the car, the hand under it and the torso are one function of the
 * hold's clocks, so what core moves and what render draws agree.
 */
import { describe, expect, it } from 'vitest';
import { STEP_MS } from '../loop';
import type { Carry } from './carry';
import {
	carriedCar,
	CAR_THROW as t,
	followArm,
	HEAD_TOP,
	holdArm,
	LEFT_ARM,
	recoilStep,
	releaseMs,
	shownThrow,
	spiralCar,
	throwReach,
	WAIST
} from './carThrow';

const at = { x: 40, y: 11.37, z: -20 };
const from = { x: 40, y: 0, z: -12, heading: 0.4 };
const held: Carry = { car: 1, ms: t.liftMs, armed: true, from };
const winding = (ms: number): Carry => ({ ...held, throwMs: ms });
const ticks = (ms: number) => Array.from({ length: Math.ceil(ms / STEP_MS) + 1 }, (_, i) => i);

/** The shoulder, turned and bent with the torso, to the hand: metres. */
function armLength(carry: Carry): number {
	const { hand, twist, bend } = holdArm(carry);
	const { right, up, ahead } = LEFT_ARM.shoulder;
	// A turn to the right carries the left shoulder forward.
	const fore = ahead * Math.cos(twist) - right * Math.sin(twist) - WAIST.ahead;
	const over = up - WAIST.up;
	// Then the bend takes it forward and down about the waist.
	const s = {
		right: right * Math.cos(twist) + ahead * Math.sin(twist),
		up: WAIST.up + over * Math.cos(bend) - fore * Math.sin(bend),
		ahead: WAIST.ahead + fore * Math.cos(bend) + over * Math.sin(bend)
	};
	return Math.hypot(hand.right - s.right, hand.up - s.up, hand.ahead - s.ahead);
}

describe('the hold (#2843)', () => {
	it('comes up from where it stood, with no jump, and over the head', () => {
		const start = carriedCar(at, 0, { ...held, ms: 0 });
		expect(start).toMatchObject({ x: from.x, y: from.y, z: from.z });
		expect(start.heading).toBeCloseTo(from.heading);
		let was = start;
		for (const i of ticks(t.liftMs)) {
			const now = carriedCar(at, 0, { ...held, ms: i * STEP_MS });
			expect(Math.hypot(now.x - was.x, now.y - was.y, now.z - was.z)).toBeLessThan(1.5);
			was = now;
		}
		expect(was.y).toBeGreaterThan(at.y + HEAD_TOP);
		// Over the machine, not out in front of it, and toward its left hand (left is -x at heading 0).
		expect(Math.abs(was.z - at.z)).toBeLessThan(1);
		expect(was.x).toBeLessThan(at.x);
		expect(was.x).toBeGreaterThan(at.x - 2.3);
		expect(was.heading).toBeCloseTo(Math.PI / 2);
	});

	it('turns with the Battloid', () => {
		const north = carriedCar(at, 0, held);
		const east = carriedCar(at, Math.PI / 2, held);
		expect(east.z - at.z).toBeCloseTo(-(north.x - at.x));
		expect(east.x - at.x).toBeCloseTo(north.z - at.z);
		expect(east.heading - north.heading).toBeCloseTo(Math.PI / 2);
	});

	it('stays over the head, on the hand and within the arm, to the release', () => {
		for (const i of ticks(releaseMs())) {
			const c = winding(Math.min(i * STEP_MS, releaseMs()));
			const car = carriedCar(at, 0, c);
			const { hand, amount } = holdArm(c);
			expect(car.y).toBeGreaterThan(at.y + HEAD_TOP);
			expect(amount).toBe(1);
			// The palm is under the car's middle: it never slides off it.
			expect(car.x - at.x).toBeCloseTo(hand.right);
			expect(car.z - at.z).toBeCloseTo(hand.ahead);
			expect(car.y + t.floor - at.y).toBeCloseTo(hand.up);
			expect(armLength(c)).toBeLessThan(LEFT_ARM.length);
		}
	});
});

describe('the pitch (#2843)', () => {
	const ahead = (ms: number) => carriedCar(at, 0, winding(ms)).z - at.z;

	it('draws back, then drives forward over the shoulder, fastest at the release', () => {
		expect(ahead(t.windMs)).toBeLessThan(ahead(0) - 1.5);
		expect(ahead(releaseMs())).toBeGreaterThan(3);
		const speeds = ticks(t.driveMs - 2 * STEP_MS).map(
			(i) => ahead(t.windMs + (i + 1) * STEP_MS) - ahead(t.windMs + i * STEP_MS)
		);
		for (let i = 1; i < speeds.length; i++) expect(speeds[i]).toBeGreaterThan(speeds[i - 1]!);
	});

	it('turns the torso back on the left, then through', () => {
		expect(holdArm(held).twist).toBeCloseTo(0);
		expect(holdArm(winding(t.windMs)).twist).toBeLessThan(-0.3);
		expect(holdArm(winding(releaseMs())).twist).toBeGreaterThan(0.3);
	});

	it('follows through from where the hand let go, down across the body, and home', () => {
		const end = holdArm(winding(releaseMs()));
		const start = followArm(0);
		expect(start.hand).toEqual(end.hand);
		expect(start.twist).toBeCloseTo(end.twist);
		const down = followArm(t.followMs);
		expect(down.hand.up).toBeLessThan(0);
		expect(down.hand.right).toBeGreaterThan(end.hand.right);
		const home = followArm(t.followMs + t.homeMs);
		expect(home.amount).toBeCloseTo(0);
		expect(home.twist).toBeCloseTo(0);
	});

	it('bends forward as the arm drives, further in the follow-through, then stands up straight (#2886)', () => {
		expect(holdArm(held).bend).toBe(0);
		expect(holdArm(winding(t.windMs)).bend).toBeCloseTo(0);
		const release = holdArm(winding(releaseMs())).bend;
		expect(release).toBeGreaterThan(0.25);
		expect(followArm(0).bend).toBeCloseTo(release);
		expect(followArm(t.followMs).bend).toBeGreaterThan(release + 0.2);
		expect(followArm(t.followMs + t.homeMs).bend).toBeCloseTo(0);
	});

	it('hands render the bend, holding and following through (#2886)', () => {
		const carry = winding(releaseMs());
		expect(throwReach({ carry }, at, 0)!.bend).toBeGreaterThan(0.25);
		expect(throwReach({ threw: { ms: t.followMs, heading: 0 } }, at, 0)!.bend).toBeGreaterThan(
			0.45
		);
	});

	it('brings the car round on the palm in the windup, nose to the throw (#2886)', () => {
		expect(carriedCar(at, 0.3, winding(0)).heading).toBeCloseTo(0.3 + Math.PI / 2);
		for (const ms of [t.windMs, releaseMs()])
			expect(carriedCar(at, 0.3, winding(ms)).heading).toBeCloseTo(0.3);
	});
});

describe('the spiral (#2886)', () => {
	const FLIGHT = 1000;
	const path = { x: 5, y: 20, z: 9 };
	const spun = (ms: number, climb = 0.4) => spiralCar(path, 0.3, climb, ms, FLIGHT, 1.5);

	it('starts just as the hand lets the car go', () => {
		const last = carriedCar(at, 0.3, winding(releaseMs()));
		const first = spun(0);
		expect(first.heading).toBeCloseTo(last.heading);
		expect(first.tilt!.pitch).toBeCloseTo(last.tilt!.pitch);
		expect(first.tilt!.roll).toBeCloseTo(last.tilt!.roll);
	});

	it('turns evenly one way about its own middle, on the flight, and ends on its wheels', () => {
		const cars = ticks(FLIGHT - STEP_MS).map((i) => spun(i * STEP_MS));
		const step = cars[1]!.tilt!.roll - cars[0]!.tilt!.roll;
		expect(step).toBeGreaterThan(0.2);
		cars.forEach((c, i) => {
			expect(c).toMatchObject(path);
			expect(c.tilt!.mid).toBe(0.75);
			expect(c.tilt!.roll).toBeCloseTo(i * step);
		});
		expect(Math.cos(spun(FLIGHT).tilt!.roll)).toBeCloseTo(1);
	});

	it('points its nose along the flight, up it and down it, never on end', () => {
		expect(spun(300, 0.4).tilt!.pitch).toBeCloseTo(-0.4);
		expect(spun(800, -0.4).tilt!.pitch).toBeCloseTo(0.4);
		const steep = -spun(300, 1.5).tilt!.pitch;
		expect(steep).toBeGreaterThan(0.4);
		expect(steep).toBeLessThan(1);
	});
});

describe('the recoil (#2843)', () => {
	it('pushes a short way, all of it inside its time, easing to rest', () => {
		const steps = ticks(t.recoilMs + 100).map((i) => recoilStep(i * STEP_MS, STEP_MS));
		expect(steps.reduce((a, b) => a + b, 0)).toBeCloseTo(t.recoil);
		expect(steps[0]).toBeGreaterThan(steps[5]!);
		expect(steps.at(-1)).toBe(0);
	});
});

describe('what render draws between steps (#2843)', () => {
	it('is the pose a little before the step, never before its start', () => {
		const carry = winding(100);
		expect(shownThrow({ carry }, 10).carry).toMatchObject({ ms: t.liftMs - 10, throwMs: 90 });
		expect(shownThrow({ carry: { ...held, ms: 5 } }, 10).carry).not.toHaveProperty('throwMs');
		expect(shownThrow({ threw: { ms: 5, heading: 1 } }, 10).threw).toEqual({ ms: 0, heading: 1 });
		expect(shownThrow({}, 10)).toEqual({});
	});

	it('puts the hand under the car on its way up too, and nowhere with empty hands', () => {
		const carry = { ...held, ms: 100 };
		const car = carriedCar(at, 0.3, carry);
		expect(throwReach({ carry }, at, 0.3)!.target).toEqual({
			x: car.x,
			y: car.y + t.floor,
			z: car.z
		});
		expect(throwReach({}, at, 0)).toBeNull();
	});
});
