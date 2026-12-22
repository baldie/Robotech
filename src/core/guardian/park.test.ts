import { describe, expect, it } from 'vitest';
import { createGraze, defaultGrazeTuning } from '../collision/graze';
import { box, type Box } from '../collision/proxy';
import type { FlightState } from '../flight/model';
import type { InputIntent } from '../input/intent';
import { STEP_MS } from '../loop';
import type { Quat } from '../math';
import {
	createMode,
	defaultGuardianTuning,
	footThrust,
	gait,
	stepGuardian,
	tapForm,
	tuningAt,
	wantsPark,
	type GuardianWorld,
	type ModeState
} from './guardian';

const tuning = { ...defaultGuardianTuning };
/** The street: its top face is y = 0. */
const street: Box = box({ x: 0, y: -30, z: 0 }, { x: 2000, y: 30, z: 2000 });
const world: GuardianWorld = {
	graze: (_, after) => ({ state: after, contact: null }),
	grazeRadius: defaultGrazeTuning.radius,
	ground: [street],
	minSpeed: 40
};
void createGraze;
const still: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false };
const east: Quat = { x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 };
const guardian = (): ModeState => ({ ...tapForm(createMode()), progress: 1, grounded: true });
const standing = (speed = 0): FlightState => ({
	position: { x: 0, y: tuning.footHeight, z: 0 },
	orientation: east,
	speed
});

function run(
	mode: ModeState,
	craft: FlightState,
	intent: InputIntent,
	seconds: number,
	out = false,
	each?: (mode: ModeState, craft: FlightState) => void
) {
	for (let t = 0; t < seconds * 1000; t += STEP_MS) {
		({ mode, craft } = stepGuardian(mode, craft, intent, STEP_MS, tuning, world, out));
		each?.(mode, craft);
	}
	return { mode, craft };
}

describe('feet down when stopped (#398)', () => {
	it('puts its feet down when stopped, over parkSeconds, and not before', () => {
		const half = run(guardian(), standing(), still, tuning.parkSeconds / 2);
		expect(half.mode.park).toBeGreaterThan(0.3);
		expect(half.mode.park).toBeLessThan(0.7);
		const done = run(guardian(), standing(), still, tuning.parkSeconds + 0.1);
		expect(done.mode.park).toBe(1);
	});

	it('stays up above the park speed, and with a stick, a turn or boost held', () => {
		expect(wantsPark(guardian(), tuning.parkSpeed + 1, still, tuning, false)).toBe(false);
		expect(wantsPark(guardian(), tuning.parkSpeed - 1, still, tuning, false)).toBe(true);
		expect(wantsPark(guardian(), 0, { ...still, pitch: -1 }, tuning, false)).toBe(false);
		expect(wantsPark(guardian(), 0, { ...still, yaw: 1 }, tuning, false)).toBe(false);
		expect(wantsPark(guardian(), 0, { ...still, boost: true }, tuning, false)).toBe(false);
	});

	it('parks with the pilot out even at a walking pace', () => {
		expect(wantsPark(guardian(), 12, still, tuning, true)).toBe(true);
		const slow = run(guardian(), standing(12), still, 2, true);
		expect(slow.mode.park).toBe(1);
	});

	it('never parks in the air, in Battloid, or as a fighter', () => {
		expect(wantsPark({ ...guardian(), grounded: false }, 0, still, tuning, true)).toBe(false);
		expect(wantsPark({ ...guardian(), form: 'battloid', stand: 1 }, 0, still, tuning, true)).toBe(
			false
		);
		expect(wantsPark(createMode(), 0, still, tuning, true)).toBe(false);
		const flying = run(
			createMode(),
			{ ...standing(60), position: { x: 0, y: 300, z: 0 } },
			still,
			1
		);
		expect(flying.mode.park).toBe(0);
	});

	it('eases back to the flying pose when it moves off', () => {
		const parked = run(guardian(), standing(), still, 2);
		expect(parked.mode.park).toBe(1);
		const off = run(parked.mode, parked.craft, { ...still, pitch: -1 }, tuning.unparkSeconds + 0.1);
		expect(off.mode.park).toBe(0);
		expect(off.craft.speed).toBeGreaterThan(0);
	});

	it('plants its feet on the street, neither sinking nor hovering, the whole way down and back up', () => {
		const seen: number[] = [];
		const check = (mode: ModeState, craft: FlightState) => {
			const sole = craft.position.y - tuningAt(tuning, mode.stand, mode.park).footHeight;
			seen.push(sole);
		};
		const parked = run(guardian(), standing(), still, 2, false, check);
		run(parked.mode, parked.craft, { ...still, pitch: -1 }, 1, false, check);
		for (const sole of seen) expect(Math.abs(sole)).toBeLessThan(1e-6);
		// And it ends at the standing height: the pivot higher than the walking pose's.
		expect(parked.craft.position.y).toBeCloseTo(tuning.parkFootHeight, 6);
		expect(tuning.parkFootHeight).toBeGreaterThan(tuning.footHeight);
	});

	it('folds back to a fighter only after the legs are up', () => {
		const parked = run(guardian(), standing(), still, 2);
		const taking = tapForm(parked.mode);
		const next = run(taking, parked.craft, still, tuning.unparkSeconds / 2);
		expect(next.mode.park).toBeGreaterThan(0);
		expect(next.mode.progress).toBe(1);
		const later = run(taking, parked.craft, still, tuning.unparkSeconds + 0.3);
		expect(later.mode.park).toBe(0);
		expect(later.mode.progress).toBeLessThan(1);
	});

	it('takes the walk off the legs as they plant', () => {
		const walking = { ...guardian(), stride: 1, gait: 1 };
		const swing = gait(walking, tuning);
		expect(swing.right).not.toBe(0);
		expect(gait({ ...walking, park: 1 }, tuning)).toEqual({ right: 0, left: 0, bob: 0 });
	});

	it('leaves Fighter and Battloid as they were: park is Guardian-only', () => {
		const b = tuningAt(tuning, 1, 1);
		expect(b.footHeight).toBe(tuning.battloid.footHeight);
		expect(tuningAt(tuning, 0.5, 1).footHeight).toBeCloseTo(tuningAt(tuning, 0.5, 0).footHeight, 9);
		const battloid: ModeState = { ...guardian(), form: 'battloid', stand: 1 };
		const stood = run(
			battloid,
			{ ...standing(), position: { x: 0, y: tuning.battloid.footHeight, z: 0 } },
			still,
			3
		);
		expect(stood.mode.park).toBe(0);
		expect(stood.craft.position.y).toBeCloseTo(tuning.battloid.footHeight, 6);
		const fighter = run(
			createMode(),
			{ ...standing(60), position: { x: 0, y: 300, z: 0 } },
			still,
			1
		);
		expect(fighter.mode).toMatchObject({ park: 0, canopy: 0, form: 'fighter' });
	});
});

describe('the canopy follows the pilot (#398)', () => {
	it('swings open over canopySeconds while the pilot is out, and shuts when they are back in', () => {
		const half = run(guardian(), standing(), still, tuning.canopySeconds / 2, true);
		expect(half.mode.canopy).toBeCloseTo(0.5, 1);
		const open = run(guardian(), standing(), still, tuning.canopySeconds + 0.1, true);
		expect(open.mode.canopy).toBe(1);
		const shut = run(open.mode, open.craft, still, tuning.canopySeconds + 0.1, false);
		expect(shut.mode.canopy).toBe(0);
	});

	it('stays shut with the pilot in', () => {
		expect(run(guardian(), standing(), still, 2, false).mode.canopy).toBe(0);
	});
});

describe('the foot thrusters (#398)', () => {
	const walking = guardian();
	it('burns full on boost, a small glow while walking, nothing parked or with the pilot out', () => {
		expect(footThrust(walking, true, 30, false, tuning)).toBe(1);
		const idle = footThrust(walking, false, tuning.walkSpeed, false, tuning);
		expect(idle).toBeGreaterThan(0);
		expect(idle).toBeLessThan(0.4);
		expect(footThrust(walking, false, 0, false, tuning)).toBe(0);
		expect(footThrust({ ...walking, park: 1 }, true, 0, false, tuning)).toBe(0);
		expect(footThrust(walking, true, 30, true, tuning)).toBe(0);
	});

	it('is the fighter burner’s, not the feet’s, until the legs are down', () => {
		expect(footThrust(createMode(), true, 100, false, tuning)).toBe(0);
		expect(footThrust({ ...walking, progress: 0.4 }, true, 30, false, tuning)).toBe(0);
	});
});
