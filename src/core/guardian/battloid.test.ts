/**
 * Battloid (#219): the full robot form, a second unfolding past Guardian on
 * the same step, the same collision and the same transform system.
 */
import { describe, expect, it } from 'vitest';
import type { Graze } from '../collision/graze';
import { defaultGrazeTuning } from '../collision/graze';
import { box, type Box } from '../collision/proxy';
import type { FlightState } from '../flight/model';
import type { InputIntent } from '../input/intent';
import { STEP_MS } from '../loop';
import { rotateVector, type Quat } from '../math';
import {
	createMode,
	defaultBattloidTuning,
	defaultGuardianTuning,
	gait,
	grounded,
	heading,
	pickBattloid,
	battloidForm,
	holdForm,
	stepGuardian,
	tapForm,
	tuningAt,
	type GuardianTuning,
	type GuardianWorld,
	type ModeState
} from './guardian';

const tuning: GuardianTuning = { ...defaultGuardianTuning, battloid: { ...defaultBattloidTuning } };
const b = defaultBattloidTuning;
const street: Box = box({ x: 0, y: -30, z: 0 }, { x: 2000, y: 30, z: 2000 });
const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const world: GuardianWorld = {
	graze: passThrough,
	grazeRadius: defaultGrazeTuning.radius,
	ground: [street],
	minSpeed: 40
};
const still: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false };
const east: Quat = { x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 };
const up = (q: Quat) => rotateVector(q, { x: 0, y: 1, z: 0 });

function run(mode: ModeState, craft: FlightState, intent: InputIntent, seconds: number) {
	let footfalls = 0;
	const impacts: number[] = [];
	const heights: number[] = [];
	for (let t = 0; t < seconds * 1000; t += STEP_MS) {
		const step = stepGuardian(mode, craft, intent, STEP_MS, tuning, world);
		({ mode, craft } = step);
		heights.push(craft.position.y);
		if (step.footfall) footfalls++;
		if (step.landed !== null) impacts.push(step.landed);
	}
	return { mode, craft, footfalls, impacts, heights };
}

const guardian = (): ModeState => ({ ...tapForm(createMode()), progress: 1, grounded: true });
const battloid = (): ModeState => ({ ...guardian(), form: 'battloid', stand: 1 });
const at = (footHeight: number): FlightState => ({
	position: { x: 0, y: footHeight, z: 0 },
	orientation: east,
	speed: 0
});

describe('pickBattloid', () => {
	it('is off unless asked for', () => {
		expect(pickBattloid('')).toBe(false);
		expect(pickBattloid('?battloid=off')).toBe(false);
		expect(pickBattloid('?battloid=on')).toBe(true);
	});
});

describe('the forms', () => {
	it('starts with no Battloid in it', () => {
		expect(createMode()).toMatchObject({ form: 'fighter', progress: 0, stand: 0 });
	});

	it('stands Guardian up on a hold, and crouches on a tap (#315)', () => {
		expect(holdForm(guardian()).form).toBe('battloid');
		expect(tapForm(battloid()).form).toBe('guardian');
	});

	it('goes from a fighter straight for Battloid, through Guardian', () => {
		expect(holdForm(createMode()).form).toBe('battloid');
	});

	it('goes all the way back to the fighter on a hold in Battloid (#315)', () => {
		expect(holdForm(battloid()).form).toBe('fighter');
	});

	it('toggles Guardian and Battloid on the Battloid button, a fighter through Guardian (#324)', () => {
		expect(battloidForm(guardian()).form).toBe('battloid');
		expect(battloidForm(battloid()).form).toBe('guardian');
		expect(battloidForm(createMode()).form).toBe('battloid');
	});

	it('is on its feet while Battloid or standing up', () => {
		expect(grounded({ ...createMode(), form: 'fighter', progress: 1, stand: 0.5 })).toBe(true);
		expect(grounded(battloid())).toBe(true);
	});
});

describe('standing up and crouching', () => {
	it('rises to Battloid height on the spot, without leaving the street or thudding', () => {
		const { mode, craft, impacts } = run(
			holdForm(guardian()),
			at(tuning.footHeight),
			still,
			b.transformSeconds + 0.1
		);
		expect(mode).toMatchObject({ form: 'battloid', progress: 1, stand: 1, grounded: true });
		expect(craft.position.y).toBeCloseTo(b.footHeight, 3);
		expect(impacts.filter((v) => v > tuning.thudSpeed)).toEqual([]);
	});

	it('crouches back to Guardian height, staying planted', () => {
		const { mode, craft, impacts, heights } = run(
			tapForm(battloid()),
			at(b.footHeight),
			still,
			b.transformSeconds + 0.1
		);
		expect(mode).toMatchObject({ form: 'guardian', progress: 1, stand: 0, grounded: true });
		expect(craft.position.y).toBeCloseTo(tuning.footHeight, 3);
		expect(impacts.filter((v) => v > tuning.thudSpeed)).toEqual([]);
		// Never airborne on the way down: each step is at or below the last.
		for (let i = 1; i < heights.length; i++)
			expect(heights[i]!).toBeLessThanOrEqual(heights[i - 1]! + 1e-9);
	});

	it('from a fighter, unfolds into Guardian first and then stands', () => {
		const craft = { ...at(200), speed: 60 };
		const half = run(holdForm(createMode()), craft, still, tuning.transformSeconds / 2);
		expect(half.mode.progress).toBeGreaterThan(0.3);
		expect(half.mode.stand).toBe(0);
		const done = run(
			holdForm(createMode()),
			craft,
			still,
			tuning.transformSeconds + b.transformSeconds + 0.1
		);
		expect(done.mode).toMatchObject({ progress: 1, stand: 1 });
	});

	it('takes off from Battloid: it crouches into Guardian, then folds into a climbing fighter', () => {
		const mid = run(holdForm(battloid()), at(b.footHeight), still, b.transformSeconds / 2);
		expect(mid.mode.progress).toBe(1);
		expect(mid.mode.stand).toBeGreaterThan(0);
		const done = run(
			holdForm(battloid()),
			at(b.footHeight),
			still,
			b.transformSeconds + tuning.transformSeconds + 0.1
		);
		expect(done.mode).toMatchObject({ form: 'fighter', progress: 0, stand: 0 });
		expect(done.craft.speed).toBeGreaterThanOrEqual(40);
		expect(done.craft.position.y).toBeGreaterThan(tuning.footHeight + 3);
	});
});

describe('Battloid on the street', () => {
	it('walks on the stick, slower than Guardian, and never rolls', () => {
		const robot = run(battloid(), at(b.footHeight), { ...still, pitch: -1, roll: 1 }, 4);
		const walker = run(guardian(), at(tuning.footHeight), { ...still, pitch: -1 }, 4);
		expect(robot.craft.speed).toBeCloseTo(b.walkSpeed, 0);
		expect(b.walkSpeed).toBeLessThan(tuning.walkSpeed);
		expect(walker.craft.speed).toBeGreaterThan(robot.craft.speed);
		expect(up(robot.craft.orientation).y).toBeCloseTo(1, 6);
		expect(heading(robot.craft.orientation)).not.toBeCloseTo(heading(east), 1);
		expect(robot.craft.position.y).toBeCloseTo(b.footHeight, 3);
	});

	it('stomps at a slower, heavier cadence than Guardian', () => {
		const robot = run(battloid(), at(b.footHeight), { ...still, pitch: -1 }, 6);
		const walker = run(guardian(), at(tuning.footHeight), { ...still, pitch: -1 }, 6);
		expect(robot.footfalls).toBeGreaterThanOrEqual(5);
		expect(robot.footfalls).toBeLessThan(walker.footfalls);
		expect(robot.footfalls).toBeLessThanOrEqual(Math.ceil(6 * b.maxCadence) + 1);
	});

	it('swings its legs further on a longer stride', () => {
		const walking = { ...battloid(), stride: 1, gait: 1 };
		expect(Math.abs(gait(walking, tuning).right)).toBeCloseTo(b.swing, 6);
	});
});

describe('tuningAt', () => {
	it('is Guardian at stand 0, Battloid at 1, and between in between', () => {
		expect(tuningAt(tuning, 0).walkSpeed).toBe(tuning.walkSpeed);
		expect(tuningAt(tuning, 1).walkSpeed).toBe(b.walkSpeed);
		expect(tuningAt(tuning, 0.5).footHeight).toBeCloseTo((tuning.footHeight + b.footHeight) / 2, 6);
		expect(tuningAt(defaultGuardianTuning, 1)).toEqual(defaultGuardianTuning);
	});
});

describe('standing still (#296)', () => {
	const cruise = { ...still, throttle: 0.5 };

	it('Guardian stands still with a flight throttle left open and the stick centred', () => {
		const { craft, footfalls } = run(guardian(), at(tuning.footHeight), cruise, 4);
		expect(craft.speed).toBeCloseTo(0, 3);
		expect(footfalls).toBe(0);
	});

	it('Battloid stands still the same way', () => {
		const { craft, footfalls } = run(battloid(), at(b.footHeight), { ...cruise, throttle: 1 }, 4);
		expect(craft.speed).toBeCloseTo(0, 3);
		expect(footfalls).toBe(0);
	});

	it('a fighter transformed at speed, with everything let go, comes to rest and stays', () => {
		const craft = { ...at(tuning.footHeight + 2), speed: 120 };
		const { craft: after, mode } = run(tapForm(createMode()), craft, cruise, 8);
		expect(mode.grounded).toBe(true);
		expect(after.speed).toBeCloseTo(0, 2);
		const later = run(mode, after, cruise, 2);
		expect(Math.hypot(later.craft.position.x - after.position.x)).toBeLessThan(0.01);
	});
});
