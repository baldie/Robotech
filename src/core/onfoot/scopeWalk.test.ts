import { describe, expect, it } from 'vitest';
import { box } from '../collision/proxy';
import {
	createPilot,
	PILOT,
	ridePilot,
	scopeIntent,
	STAND_STILL,
	stepPilot,
	type FootIntent,
	type Pilot
} from './pilot';
import { SCOPE_WALK } from './suitRadar';

const STEP = 1000 / 60;
const ground = [box({ x: 0, y: -0.5, z: 0 }, { x: 200, y: 0.5, z: 200 })];

/** The pilot after `n` steps of the same intent. */
function walk(pilot: Pilot, intent: FootIntent, n: number) {
	let p = pilot;
	let jumped = false;
	for (let i = 0; i < n; i++) {
		const s = stepPilot(p, intent, STEP, PILOT, ground);
		jumped ||= !!s.jumped;
		p = s.pilot;
	}
	return { pilot: p, jumped };
}

const speed = (p: Pilot) => Math.hypot(p.vx, p.vz);
const start = () => createPilot({ x: 0, y: 0, z: 0 }, 0);

describe('the suit radar held (#1236): a slow walk and a slow turn', () => {
	it('walks no faster than SCOPE_WALK, sprint held or not', () => {
		const { pilot } = walk(start(), { ...STAND_STILL, forward: 1, sprint: true, radar: true }, 120);
		expect(pilot.radar?.on).toBe(true);
		expect(speed(pilot)).toBeCloseTo(SCOPE_WALK.speed, 2);
		expect(SCOPE_WALK.speed).toBeLessThan(PILOT.jog);
	});

	it('turns the look no faster than SCOPE_WALK.turnRate, either way and up or down', () => {
		const p0 = start();
		const { pilot } = walk(p0, { ...STAND_STILL, turn: 0.5, tilt: 0.5, radar: true }, 30);
		const most = (SCOPE_WALK.turnRate * (30 * STEP)) / 1000;
		expect(pilot.yaw - p0.yaw).toBeCloseTo(most, 6);
		expect(pilot.pitch - p0.pitch).toBeCloseTo(most, 6);
		const left = walk(p0, { ...STAND_STILL, turn: -0.5, radar: true }, 30).pilot;
		expect(left.yaw - p0.yaw).toBeCloseTo(-most, 6);
	});

	it('never jumps, and drops a jump kept from before the press', () => {
		expect(walk(start(), { ...STAND_STILL, jump: true, radar: true }, 30).jumped).toBe(false);
		const kept: Pilot = { ...start(), jumpBuffer: PILOT.jumpBuffer };
		const s = stepPilot(kept, { ...STAND_STILL, radar: true }, STEP, PILOT, ground);
		expect(s.jumped).toBe(false);
		expect(s.pilot.jumpBuffer).toBeUndefined();
	});

	it('stands up rather than crouch', () => {
		const crouched = walk(start(), { ...STAND_STILL, crouch: true }, 30).pilot;
		expect(crouched.crouch).toBeCloseTo(1, 3);
		const held = walk(crouched, { ...STAND_STILL, crouch: true, radar: true }, 30).pilot;
		expect(held.crouch).toBeCloseTo(0, 3);
	});

	it('gives it all back the step the button is let go', () => {
		const held = walk(start(), { ...STAND_STILL, forward: 1, sprint: true, radar: true }, 60).pilot;
		const free = walk(held, { ...STAND_STILL, forward: 1, sprint: true }, 120).pilot;
		expect(free.radar?.on).toBe(false);
		expect(speed(free)).toBeCloseTo(PILOT.sprint, 1);
		expect(walk(free, { ...STAND_STILL, jump: true }, 1).jumped).toBe(true);
		const p0 = free;
		const turned = walk(p0, { ...STAND_STILL, turn: 0.5 }, 1).pilot;
		expect(turned.yaw - p0.yaw).toBeCloseTo(0.5, 6);
	});

	it('leaves a press a lift took alone: no slow walk for a lift button', () => {
		// The lift's own step takes the press (onfoot/lift); the button still down as it lands.
		const rode = ridePilot(start(), { ...STAND_STILL, radar: true }, 0, STEP, PILOT, true);
		const { pilot } = walk(rode, { ...STAND_STILL, forward: 1, radar: true }, 120);
		expect(pilot.radar?.on).toBe(false);
		expect(speed(pilot)).toBeCloseTo(PILOT.jog, 1);
	});

	it('keeps the stick in the intent and caps only the turn and the moves', () => {
		const i = scopeIntent(
			{ forward: 1, right: -1, turn: 1, tilt: -1, sprint: true, jump: true, crouch: true },
			0.1
		);
		expect(i).toMatchObject({ forward: 1, right: -1, sprint: false, jump: false, crouch: false });
		expect(i.turn).toBeCloseTo(SCOPE_WALK.turnRate * 0.1, 9);
		expect(i.tilt).toBeCloseTo(-SCOPE_WALK.turnRate * 0.1, 9);
	});
});

describe('the slow walk is a walk (#1236)', () => {
	it('is reached under Quake friction, not stalled under the stop speed', () => {
		const t = PILOT;
		// The push a step must beat the fixed friction a step under stopSpeed.
		expect(t.accelerate * SCOPE_WALK.speed).toBeGreaterThan(t.stopSpeed * t.friction);
		expect(SCOPE_WALK.speed).toBeLessThan(t.crouchSpeed);
	});
});
