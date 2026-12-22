import { describe, expect, it } from 'vitest';
import {
	BREATH,
	BREATH_START,
	breathAt,
	isStill,
	jointPositions,
	pickBreath,
	pilotBody,
	PILOT_JOINTS,
	stepBreath,
	type BreathState,
	type PilotBodyInput
} from './pilotRig';

const STILL: PilotBodyInput = { stride: 0, gait: 0, crouch: 0, air: 0, vy: 0, moving: 0 };

function run(s: BreathState, still: boolean, ms: number, dt = 1000 / 60): BreathState {
	for (let t = 0; t < ms; t += dt) s = stepBreath(s, still, dt);
	return s;
}

function angle(a: { x: number; y: number; z: number; w: number }, b: typeof a): number {
	const dot = Math.abs(a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w);
	return 2 * Math.acos(Math.min(1, dot));
}

describe('the pilot breathes standing still (#1001)', () => {
	it('starts breathing after a short pause stood still, at one breath every 3–4 s', () => {
		expect(BREATH.period).toBeGreaterThanOrEqual(3);
		expect(BREATH.period).toBeLessThanOrEqual(4);
		const early = run(BREATH_START, true, (BREATH.pause * 1000) / 2);
		expect(early.idle).toBe(0);
		const settled = run(BREATH_START, true, 3000);
		expect(settled.idle).toBeGreaterThan(0.95);
		// The breath comes and goes over a period.
		expect(breathAt(0)).toBe(0);
		expect(breathAt(0.5)).toBeCloseTo(1);
		expect(breathAt(1)).toBeCloseTo(0);
	});

	it('stops the moment the pilot moves, and comes back after it stops again', () => {
		const breathing = run(BREATH_START, true, 3000);
		const moved = run(breathing, false, 300);
		expect(moved.idle).toBeLessThan(0.01);
		expect(moved.still).toBe(0);
		expect(run(moved, true, 3000).idle).toBeGreaterThan(0.95);
	});

	it('counts as still only on the ground, slower than a creep and not crouched', () => {
		expect(isStill(true, 0, 0, 0)).toBe(true);
		expect(isStill(true, 0.05, 0.02, undefined)).toBe(true);
		expect(isStill(true, 1.3, 0, 0)).toBe(false);
		expect(isStill(false, 0, 0, 0)).toBe(false);
		expect(isStill(true, 0, 0, 1)).toBe(false);
	});

	it('lifts the chest and shoulders and bobs the head, a little', () => {
		const rest = pilotBody(STILL);
		const top = pilotBody({ ...STILL, breath: { phase: 0.5, idle: 1 } });
		expect(angle(rest.joints.chest!, top.joints.chest!)).toBeCloseTo(BREATH.chest, 5);
		expect(angle(rest.joints.upper_arm_L!, top.joints.upper_arm_L!)).toBeGreaterThan(0.02);
		expect(angle(rest.joints.upper_arm_R!, top.joints.upper_arm_R!)).toBeGreaterThan(0.02);
		const a = jointPositions(rest);
		const b = jointPositions(top);
		// The hands rise with the shoulders; the head moves, under a centimetre or two.
		expect(b.hand_L.y).toBeGreaterThan(a.hand_L.y);
		const head = Math.hypot(b.head.x - a.head.x, b.head.y - a.head.y, b.head.z - a.head.z);
		expect(head).toBeGreaterThan(0.001);
		expect(head).toBeLessThan(0.02);
	});

	it('never moves the feet, the legs or the hips: the body stays where the camera and aim follow it', () => {
		const rest = pilotBody(STILL);
		for (const phase of [0.1, 0.25, 0.5, 0.8]) {
			const p = pilotBody({ ...STILL, breath: { phase, idle: 1 } });
			expect(p.lift).toEqual(rest.lift);
			for (const name of [
				'hips',
				'spine',
				'upper_leg_L',
				'lower_leg_L',
				'foot_L',
				'upper_leg_R',
				'lower_leg_R',
				'foot_R'
			] as const)
				expect(p.joints[name]).toEqual(rest.joints[name]);
		}
	});

	it('breathes only on its feet: kneeling, crouch-walking and in the air are as they were', () => {
		const breath = { phase: 0.5, idle: 1 };
		for (const input of [
			{ ...STILL, crouch: 1 },
			{ ...STILL, crouch: 1, moving: 1, stride: 0.3 },
			{ ...STILL, air: 1, vy: 2 }
		])
			expect(pilotBody({ ...input, breath })).toEqual(pilotBody(input));
	});

	it('changes nothing with idle 0 or without a breath, as ?breath=off has it', () => {
		const rest = pilotBody(STILL);
		expect(pilotBody({ ...STILL, breath: { phase: 0.5, idle: 0 } })).toEqual(rest);
	});

	it('eases in and out without a pop: no joint jumps between frames', () => {
		let s = BREATH_START;
		let last = pilotBody({ ...STILL, breath: s });
		let worst = 0;
		for (let i = 0; i < 600; i++) {
			s = stepBreath(s, i < 400, 1000 / 60);
			const next = pilotBody({ ...STILL, breath: s });
			for (const name of PILOT_JOINTS) {
				const a = last.joints[name];
				const b = next.joints[name];
				if (a && b) worst = Math.max(worst, angle(a, b));
			}
			last = next;
		}
		expect(worst).toBeLessThan(0.01);
	});

	it('is standard, with ?breath=off the debug kill switch', () => {
		expect(pickBreath('')).toBe(true);
		expect(pickBreath('?breath=on')).toBe(true);
		expect(pickBreath('?breath=off')).toBe(false);
		expect(pickBreath('?breath=0')).toBe(false);
	});
});
