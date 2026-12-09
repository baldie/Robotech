import { describe, expect, it } from 'vitest';
import { box, type Box } from '../collision/proxy';
import { STEP_MS } from '../loop';
import {
	createPilot,
	PILOT,
	STAND_STILL,
	stepPilot,
	turnBetween,
	type FootIntent,
	type Pilot
} from './pilot';

const floor: Box = box({ x: 0, y: -1, z: 0 }, { x: 500, y: 1, z: 500 });
const run = (forward = 1, right = 0, sprint = false): FootIntent => ({
	forward,
	right,
	turn: 0,
	tilt: 0,
	sprint
});

function go(pilot: Pilot, intent: FootIntent, seconds: number, boxes: readonly Box[] = [floor]) {
	let footfalls = 0;
	let lowest = Infinity;
	for (let t = 0; t < seconds * 1000; t += STEP_MS) {
		const step = stepPilot(pilot, intent, STEP_MS, PILOT, boxes);
		pilot = step.pilot;
		if (step.footfall) footfalls++;
		lowest = Math.min(lowest, pilot.position.y);
	}
	return { pilot, footfalls, lowest };
}

describe('the pilot on foot (#222)', () => {
	it('runs where the look points at a jog, faster sprinting, and its feet fall', () => {
		const start = createPilot({ x: 0, y: 0, z: 0 }, 0);
		const jog = go(start, run(), 2);
		expect(jog.pilot.position.z).toBeGreaterThan(PILOT.jog * 1.7);
		expect(jog.pilot.position.z).toBeLessThan(PILOT.jog * 2);
		expect(Math.abs(jog.pilot.position.x)).toBeLessThan(1e-6);
		expect(jog.footfalls).toBeGreaterThan(4);
		expect(jog.pilot.grounded).toBe(true);
		const sprint = go(start, run(1, 0, true), 2);
		expect(sprint.pilot.position.z).toBeGreaterThan(jog.pilot.position.z * 1.4);
	});

	it('strafes across the look and turns the body to the way it runs', () => {
		const out = go(createPilot({ x: 0, y: 0, z: 0 }, 0), run(0, 1), 1);
		// Right of +z is +x.
		expect(out.pilot.position.x).toBeGreaterThan(3);
		expect(Math.abs(out.pilot.position.z)).toBeLessThan(1e-6);
		expect(out.pilot.facing).toBeCloseTo(Math.PI / 2, 3);
		// The look stays where it was.
		expect(out.pilot.yaw).toBeCloseTo(0, 6);
	});

	it('is no faster on a diagonal', () => {
		const out = go(createPilot({ x: 0, y: 0, z: 0 }, 0), run(1, 1), 2);
		const d = Math.hypot(out.pilot.position.x, out.pilot.position.z);
		expect(d).toBeLessThan(PILOT.jog * 2);
	});

	it('stands still with the stick let go', () => {
		const moving = go(createPilot({ x: 0, y: 0, z: 0 }, 0), run(), 1).pilot;
		const stopped = go(moving, STAND_STILL, 1).pilot;
		expect(Math.hypot(stopped.vx, stopped.vz)).toBeLessThan(0.01);
		expect(stopped.gait).toBeLessThan(0.05);
	});

	it('turns and tilts the look, and the tilt stops at its limits', () => {
		let p = createPilot({ x: 0, y: 0, z: 0 }, 0);
		p = stepPilot(p, { ...STAND_STILL, turn: 0.5, tilt: 5 }, STEP_MS, PILOT, [floor]).pilot;
		expect(p.yaw).toBeCloseTo(0.5, 6);
		expect(p.pitch).toBe(PILOT.pitchMax);
		p = stepPilot(p, { ...STAND_STILL, tilt: -9 }, STEP_MS, PILOT, [floor]).pilot;
		expect(p.pitch).toBe(PILOT.pitchMin);
	});

	it('is stopped by a wall and slides along it', () => {
		const wall = box({ x: 0, y: 2, z: 5 }, { x: 20, y: 2, z: 0.2 });
		// Into the wall at an angle: it ends up against it, still moving along.
		const out = go(createPilot({ x: 0, y: 0, z: 0 }, 0.5), run(), 2, [floor, wall]);
		expect(out.pilot.position.z).toBeLessThanOrEqual(5 - 0.2 - PILOT.radius + 1e-6);
		expect(out.pilot.position.x).toBeGreaterThan(3);
	});

	it('steps up a kerb and a stair riser, but not a waist-high wall', () => {
		const riser = box({ x: 0, y: 0.2, z: 6 }, { x: 5, y: 0.2, z: 2 });
		const up = go(createPilot({ x: 0, y: 0, z: 0 }, 0), run(), 1.5, [floor, riser]);
		expect(up.pilot.position.y).toBeCloseTo(0.4, 6);
		const ledge = box({ x: 0, y: 0.45, z: 6 }, { x: 5, y: 0.45, z: 2 });
		const stopped = go(createPilot({ x: 0, y: 0, z: 0 }, 0), run(), 1.5, [floor, ledge]);
		expect(stopped.pilot.position.y).toBeCloseTo(0, 6);
		expect(stopped.pilot.position.z).toBeLessThan(4);
	});

	it('walks down steps without leaving its feet, and drops off a low wall', () => {
		const deck = box({ x: 0, y: 0.9, z: 0 }, { x: 3, y: 0.9, z: 3 });
		const step = box({ x: 0, y: 0.7, z: 0 }, { x: 3, y: 0.7, z: 3.4 });
		let p = createPilot({ x: 0, y: 3, z: 0 }, 0);
		let wasGrounded = true;
		let flew = false;
		for (let t = 0; t < 1500; t += STEP_MS) {
			p = stepPilot(p, run(), STEP_MS, PILOT, [floor, deck, step]).pilot;
			// Off the deck onto the step (0.4 down): never airborne for it.
			if (p.position.z > 3 && p.position.z < 3.3 && !p.grounded) flew = true;
			wasGrounded = p.grounded;
		}
		expect(flew).toBe(false);
		expect(wasGrounded).toBe(true);
		expect(p.position.y).toBeCloseTo(0, 6);
	});

	it('stops at an edge deeper than it would jump, and slides along it', () => {
		const roof = box({ x: 0, y: 1.5, z: 0 }, { x: 3, y: 1.5, z: 3 });
		// Straight at the edge: it stops there, still up.
		const at = go(createPilot({ x: 0, y: 3, z: 0 }, 0), run(), 3, [floor, roof]);
		expect(at.pilot.position.y).toBeCloseTo(3, 6);
		expect(at.pilot.position.z).toBeGreaterThan(2.5);
		expect(at.pilot.position.z).toBeLessThanOrEqual(3);
		// At it slantwise: it keeps going along the edge.
		const slant = go(
			createPilot({ x: -2, y: 3, z: 2.9 }, 0),
			{ ...STAND_STILL, forward: 1, right: 1 },
			0.6,
			[floor, roof]
		);
		expect(slant.pilot.position.y).toBeCloseTo(3, 6);
		expect(slant.pilot.position.x).toBeGreaterThan(-0.5);
	});

	it('never falls through a thin floor, however far it drops', () => {
		const slab = box({ x: 0, y: -0.15, z: 0 }, { x: 10, y: 0.15, z: 10 });
		const out = go(createPilot({ x: 0, y: 40, z: 0 }, 0), STAND_STILL, 5, [slab]);
		expect(out.pilot.position.y).toBeCloseTo(0, 6);
		expect(out.lowest).toBeGreaterThanOrEqual(-1e-9);
		expect(out.pilot.grounded).toBe(true);
	});

	it('meets a car turned on the street as a solid', () => {
		const yaw = 0.6;
		const car = box(
			{ x: 0, y: 0.75, z: 6 },
			{ x: 1, y: 0.75, z: 2.3 },
			{ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }
		);
		const out = go(createPilot({ x: 0, y: 0, z: 0 }, 0), run(), 3, [floor, car]);
		// It goes round or stops, never through the middle of the car.
		const d = Math.hypot(out.pilot.position.x, out.pilot.position.z - 6);
		expect(d).toBeGreaterThan(1 + PILOT.radius - 0.05);
	});

	it('measures turns the short way round', () => {
		expect(turnBetween(3, -3)).toBeCloseTo(2 * Math.PI - 6, 9);
		expect(turnBetween(-3, 3)).toBeCloseTo(6 - 2 * Math.PI, 9);
		expect(turnBetween(0, 1)).toBeCloseTo(1, 9);
	});
});
