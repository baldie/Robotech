import { describe, expect, it } from 'vitest';
import { createGraze, defaultGrazeTuning, type Graze } from '../collision/graze';
import { box, type Box } from '../collision/proxy';
import type { FlightState } from '../flight/model';
import type { InputIntent } from '../input/intent';
import { STEP_MS } from '../loop';
import { G } from '../arrival/debris';
import { rotateVector, type Quat } from '../math';
import {
	createMode,
	defaultGuardianTuning,
	gait,
	heading,
	level,
	pickGuardian,
	stepGuardian,
	tapForm,
	tuningAt,
	type GuardianWorld,
	type ModeState
} from './guardian';

const tuning = { ...defaultGuardianTuning };
const street: Box = box({ x: 0, y: -30, z: 0 }, { x: 2000, y: 30, z: 2000 });
const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const world = (over: Partial<GuardianWorld> = {}): GuardianWorld => ({
	graze: passThrough,
	grazeRadius: defaultGrazeTuning.radius,
	ground: [street],
	minSpeed: 40,
	...over
});
const still: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false };
/** Nose down +X, level. */
const east: Quat = { x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 };
const forward = (q: Quat) => rotateVector(q, { x: 0, y: 0, z: 1 });
const up = (q: Quat) => rotateVector(q, { x: 0, y: 1, z: 0 });

function run(
	mode: ModeState,
	craft: FlightState,
	intent: InputIntent,
	seconds: number,
	w = world()
): { mode: ModeState; craft: FlightState; footfalls: number; impacts: number[] } {
	let footfalls = 0;
	const impacts: number[] = [];
	for (let t = 0; t < seconds * 1000; t += STEP_MS) {
		const step = stepGuardian(mode, craft, intent, STEP_MS, tuning, w);
		({ mode, craft } = step);
		if (step.footfall) footfalls++;
		if (step.landed !== null) impacts.push(step.landed);
	}
	return { mode, craft, footfalls, impacts };
}

const guardian = (): ModeState => ({ ...tapForm(createMode()), progress: 1, grounded: true });
const standing = (): FlightState => ({
	position: { x: 0, y: tuning.footHeight, z: 0 },
	orientation: east,
	speed: 0
});

describe('its weight', () => {
	it("is the city's gravity (#215's G), not a second constant (#252 review)", () => {
		expect(defaultGuardianTuning.gravity).toBe(G);
	});
});

describe('pickGuardian', () => {
	it('is always there in the city, and only there (#251: no switch)', () => {
		expect(pickGuardian('', 'city')).toEqual(defaultGuardianTuning);
		expect(pickGuardian('?guardian=on', 'city')).toEqual(defaultGuardianTuning);
		expect(pickGuardian('', 'space')).toBeNull();
		expect(pickGuardian('?guardian=on', 'space')).toBeNull();
	});
	it('keeps ?guardian=off as a debug kill switch', () => {
		expect(pickGuardian('?guardian=off', 'city')).toBeNull();
	});
});

describe('the transform', () => {
	it('starts in Fighter and one press heads for Guardian; another heads back', () => {
		const mode = createMode();
		expect(mode).toMatchObject({ form: 'fighter', progress: 0 });
		expect(tapForm(mode).form).toBe('guardian');
		expect(tapForm(tapForm(mode)).form).toBe('fighter');
	});

	it('takes transformSeconds each way, and reverses mid-way from where it is', () => {
		const craft = { ...standing(), position: { x: 0, y: 200, z: 0 }, speed: 60 };
		const half = run(tapForm(createMode()), craft, still, tuning.transformSeconds / 2);
		expect(half.mode.progress).toBeCloseTo(0.5, 1);
		const back = run(tapForm(half.mode), half.craft, still, tuning.transformSeconds / 4);
		expect(back.mode.progress).toBeCloseTo(0.25, 1);
		const done = run(tapForm(createMode()), craft, still, tuning.transformSeconds + 0.05);
		expect(done.mode.progress).toBe(1);
	});
});

describe('Guardian on the ground', () => {
	it('falls under gravity, lands on its feet with a thud, and stays planted', () => {
		const dropped = { ...standing(), position: { x: 0, y: 40, z: 0 } };
		const { mode, craft, impacts } = run({ ...guardian(), grounded: false }, dropped, still, 4);
		expect(mode.grounded).toBe(true);
		// Stopped, it stands on its feet (#398): the pivot at the standing height.
		expect(craft.position.y).toBeCloseTo(tuningAt(tuning, 0, mode.park).footHeight, 5);
		expect(impacts).toHaveLength(1);
		// From ~34 m up the soles hit at about sqrt(2 g h).
		expect(impacts[0]).toBeGreaterThan(Math.sqrt(2 * tuning.gravity * 30));
	});

	it('strafes on A/D (#657): sideways against its heading, the heading unchanged', () => {
		// D, as the device layer reads it with strafing on: roll for the fighter, strafe on its legs.
		const d = { ...still, roll: 1, ground: { turn: 0, strafe: 1 } };
		const { craft, mode, footfalls } = run(guardian(), standing(), d, 3);
		expect(heading(craft.orientation)).toBeCloseTo(heading(east), 6);
		expect(up(craft.orientation).y).toBeCloseTo(1, 6);
		// Facing +x, its right is -z.
		expect(craft.position.z).toBeLessThan(-tuning.strafeSpeed * 2);
		expect(Math.abs(craft.position.x)).toBeLessThan(1e-6);
		expect(mode.side).toBeCloseTo(tuning.strafeSpeed, 0);
		expect(craft.speed).toBeCloseTo(0, 3);
		// It walks sideways: footfalls, and its feet are not parked.
		expect(footfalls).toBeGreaterThan(2);
		expect(mode.park).toBe(0);
		// A is left.
		const a = run(
			guardian(),
			standing(),
			{ ...still, roll: -1, ground: { turn: 0, strafe: -1 } },
			3
		);
		expect(a.craft.position.z).toBeGreaterThan(tuning.strafeSpeed * 2);
		// Let go, it stops.
		const after = run(mode, craft, { ...still, ground: { turn: 0, strafe: 0 } }, 3);
		expect(after.mode.side).toBeCloseTo(0, 1);
	});

	it('turns on the ground reading, not the roll, with strafing on (#657)', () => {
		const arrows = { ...still, yaw: 1, ground: { turn: 1, strafe: 0 } };
		const { craft } = run(guardian(), standing(), arrows, 1);
		const turned = (heading(craft.orientation) - heading(east)) * (180 / Math.PI);
		expect(Math.abs(turned)).toBeGreaterThan(tuning.turnRate * 0.8);
		expect(Math.hypot(craft.position.x, craft.position.z)).toBeLessThan(1e-6);
	});

	it('strafes slower as Battloid (#657)', () => {
		expect(tuning.battloid.strafeSpeed).toBeLessThan(tuning.strafeSpeed);
		expect(tuningAt(tuning, 1).strafeSpeed).toBe(tuning.battloid.strafeSpeed);
	});

	it('never rolls: with ?strafe=off (no ground reading) roll input turns it, and it stays upright', () => {
		const rolling = { ...still, roll: 1 };
		const { craft } = run(guardian(), standing(), rolling, 1);
		expect(up(craft.orientation).y).toBeCloseTo(1, 6);
		const turned = (heading(craft.orientation) - heading(east)) * (180 / Math.PI);
		expect(Math.abs(turned)).toBeGreaterThan(tuning.turnRate * 0.8);
	});

	it('levels out of a banked, diving fighter as it transforms', () => {
		const n = Math.hypot(0.3, 0.5, 0.4, 0.7);
		const craft = {
			position: { x: 0, y: 100, z: 0 },
			orientation: { x: 0.3 / n, y: 0.5 / n, z: 0.4 / n, w: 0.7 / n },
			speed: 80
		};
		const { craft: after } = run(tapForm(createMode()), craft, still, tuning.transformSeconds);
		expect(up(after.orientation).y).toBeGreaterThan(0.999);
	});

	it('walks on the stick alone: the flight throttle does not walk it (#296)', () => {
		const open = run(guardian(), standing(), { ...still, throttle: 1 }, 3);
		expect(open.craft.speed).toBeCloseTo(0, 3);
		const pushed = run(guardian(), standing(), { ...still, pitch: -1 }, 3);
		expect(pushed.craft.speed).toBeCloseTo(tuning.walkSpeed, 0);
		expect(forward(pushed.craft.orientation).x).toBeCloseTo(1, 6);
		expect(pushed.craft.position.x).toBeGreaterThan(tuning.walkSpeed * 2);
		const pulled = run(guardian(), standing(), { ...still, pitch: 1 }, 3);
		expect(pulled.craft.speed).toBeCloseTo(-tuning.reverseSpeed, 0);
		const idle = run(guardian(), standing(), still, 3);
		expect(idle.craft.speed).toBeCloseTo(0, 3);
	});

	it('stomps: footfalls at a heavy cadence while walking, none standing or skating', () => {
		const walk = run(guardian(), standing(), { ...still, pitch: -1 }, 4);
		expect(walk.footfalls).toBeGreaterThanOrEqual(6);
		expect(walk.footfalls).toBeLessThanOrEqual(Math.ceil(4 * tuning.maxCadence) + 1);
		expect(run(guardian(), standing(), still, 4).footfalls).toBe(0);
		const skate = run(guardian(), standing(), { ...still, boost: true }, 4);
		expect(skate.craft.speed).toBeCloseTo(tuning.dashSpeed, 0);
		expect(skate.footfalls).toBe(0);
	});

	it('cannot walk through a building', () => {
		// A wall 40 m east, 100 m tall.
		const wall = box({ x: 60, y: 50, z: 0 }, { x: 20, y: 50, z: 100 });
		const graze = createGraze([wall], defaultGrazeTuning);
		const w = world({ graze, ground: [street, wall] });
		const { craft } = run(guardian(), standing(), { ...still, pitch: -1 }, 5, w);
		expect(craft.position.x).toBeLessThan(40);
		expect(craft.position.y).toBeCloseTo(tuning.footHeight, 3);
	});

	it('hovers on its thrusters when boost is held in the air', () => {
		const high = { ...standing(), position: { x: 0, y: 80, z: 0 } };
		const fall = run({ ...guardian(), grounded: false }, high, still, 1.5);
		const hover = run({ ...guardian(), grounded: false }, high, { ...still, boost: true }, 1.5);
		expect(hover.craft.position.y).toBeGreaterThan(fall.craft.position.y + 5);
	});
});

describe('taking off', () => {
	it('leaves the street climbing, at flying speed, by the end of the transform', () => {
		const { mode, craft } = run(
			tapForm(guardian()),
			standing(),
			{ ...still, throttle: 0.5 },
			tuning.transformSeconds + 0.05
		);
		expect(mode).toMatchObject({ form: 'fighter', progress: 0 });
		expect(craft.speed).toBeGreaterThanOrEqual(40);
		expect(craft.position.y).toBeGreaterThan(tuning.footHeight + 3);
		expect(forward(craft.orientation).y).toBeGreaterThan(0.1);
	});
});

describe('gait', () => {
	it('swings the legs opposite ways and drops the body at each footfall', () => {
		const walking = { ...guardian(), stride: 1, gait: 1 };
		const pose = gait(walking, tuning);
		expect(pose.right).toBeCloseTo(-pose.left, 6);
		expect(Math.abs(pose.right)).toBeGreaterThan(0);
		expect(pose.bob).toBeCloseTo(-tuning.bob, 6);
		expect(gait({ ...walking, stride: 1.5 }, tuning).bob).toBeCloseTo(0, 6);
		expect(gait({ ...walking, gait: 0 }, tuning)).toEqual({ right: 0, left: 0, bob: 0 });
	});
});

describe('level', () => {
	it('is a pure turn about +Y', () => {
		const q = level(Math.PI / 2);
		expect(forward(q).x).toBeCloseTo(1, 9);
		expect(up(q).y).toBeCloseTo(1, 9);
		expect(heading(q)).toBeCloseTo(Math.PI / 2, 9);
	});
});

describe('ledges (#252 review)', () => {
	const walkInto = (block: Box) => {
		const graze = createGraze([block], defaultGrazeTuning);
		return run(
			guardian(),
			standing(),
			{ ...still, pitch: -1 },
			4,
			world({ graze, ground: [street, block] })
		);
	};

	it('is stopped by a block taller than stepUp, with no landing thuds', () => {
		const block = box({ x: 40, y: 2, z: 0 }, { x: 10, y: 2, z: 50 });
		const { craft, impacts } = walkInto(block);
		expect(craft.position.x).toBeLessThan(33);
		expect(craft.position.y).toBeCloseTo(tuning.footHeight, 3);
		expect(impacts.filter((v) => v > tuning.thudSpeed)).toEqual([]);
	});

	it('steps up onto a kerb no taller than stepUp, quietly', () => {
		const kerb = box({ x: 130, y: 0.5, z: 0 }, { x: 100, y: 0.5, z: 50 });
		const { craft, impacts } = walkInto(kerb);
		expect(craft.position.x).toBeGreaterThan(40);
		expect(craft.position.y).toBeCloseTo(tuning.footHeight + 1, 3);
		expect(impacts.filter((v) => v > tuning.thudSpeed)).toEqual([]);
	});
});
