import { describe, expect, it } from 'vitest';
import { box, type Box } from '../collision/proxy';
import { STEP_MS } from '../loop';
import {
	createPilot,
	lookFrom,
	PILOT,
	ridePilot,
	STAND_STILL,
	stepPilot,
	strideLengthAt,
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

function go(
	pilot: Pilot,
	intent: FootIntent,
	seconds: number,
	boxes: readonly Box[] = [floor],
	tuning = PILOT
) {
	let footfalls = 0;
	let lowest = Infinity;
	for (let t = 0; t < seconds * 1000; t += STEP_MS) {
		const step = stepPilot(pilot, intent, STEP_MS, tuning, boxes);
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

	it('strafes across the look on A/D, the body still facing the look (#657)', () => {
		const out = go(createPilot({ x: 0, y: 0, z: 0 }, 0), run(0, 1), 1);
		// Right of +z is +x.
		expect(out.pilot.position.x).toBeGreaterThan(3);
		expect(Math.abs(out.pilot.position.z)).toBeLessThan(1e-6);
		expect(out.pilot.facing).toBeCloseTo(0, 6);
		// The look stays where it was.
		expect(out.pilot.yaw).toBeCloseTo(0, 6);
		// Backing off, it keeps facing the look too.
		const back = go(createPilot({ x: 0, y: 0, z: 0 }, 0), run(-1, 0), 1);
		expect(back.pilot.position.z).toBeLessThan(-3);
		expect(back.pilot.facing).toBeCloseTo(0, 6);
	});

	it('turns the body round to face the look once it moves (#657)', () => {
		// Set down facing +x, the look along +z: running forward swings it to the look.
		const start = { ...createPilot({ x: 0, y: 0, z: 0 }, Math.PI / 2), yaw: 0 };
		expect(go(start, run(0, 1), 1).pilot.facing).toBeCloseTo(0, 3);
		// Standing still, it stays as it was.
		expect(go(start, STAND_STILL, 1).pilot.facing).toBeCloseTo(Math.PI / 2, 6);
	});

	it('with ?strafe=off, turns the body to the way it runs, as before', () => {
		const old = { ...PILOT, faceLook: false };
		const out = go(createPilot({ x: 0, y: 0, z: 0 }, 0), run(0, 1), 1, [floor], old);
		expect(out.pilot.position.x).toBeGreaterThan(3);
		expect(out.pilot.facing).toBeCloseTo(Math.PI / 2, 3);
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

describe('jump and crouch (#416)', () => {
	const at = () => createPilot({ x: 0, y: 0, z: 0 }, 0);

	it('jumps about a metre from its feet, lands, and says so', () => {
		let p = at();
		const push = stepPilot(p, { ...STAND_STILL, jump: true }, STEP_MS, PILOT, [floor]);
		expect(push.jumped).toBe(true);
		p = push.pilot;
		expect(p.grounded).toBe(false);
		let top = 0;
		let landed: number | null = null;
		let steps = 0;
		while (!p.grounded && steps < 200) {
			const s = stepPilot(p, STAND_STILL, STEP_MS, PILOT, [floor]);
			p = s.pilot;
			top = Math.max(top, p.position.y);
			landed = s.landed ?? landed;
			steps++;
		}
		expect(top).toBeGreaterThan(0.9);
		expect(top).toBeLessThan(1.4);
		expect(p.grounded).toBe(true);
		expect(p.position.y).toBe(0);
		// Up and down in under a second, landing hard enough to be heard.
		expect(steps * STEP_MS).toBeLessThan(1000);
		expect(landed).toBeGreaterThan(PILOT.landSpeed);
	});

	it('never jumps again in the air, and a step off the kerb is no landing', () => {
		let p = stepPilot(at(), { ...STAND_STILL, jump: true }, STEP_MS, PILOT, [floor]).pilot;
		p = go(p, STAND_STILL, 0.15).pilot;
		const vy = p.vy;
		const again = stepPilot(p, { ...STAND_STILL, jump: true }, STEP_MS, PILOT, [floor]);
		expect(again.jumped).toBe(false);
		expect(again.pilot.vy).toBeLessThan(vy);
		// Walking off a 0.25 m kerb: a step down, nothing to hear.
		const kerb = box({ x: 0, y: 0.125 - 1, z: 0 }, { x: 500, y: 1, z: 2 });
		let q = createPilot({ x: 0, y: 0.25, z: 0 }, 0);
		let heard = false;
		for (let i = 0; i < 90; i++) {
			const s = stepPilot(q, run(), STEP_MS, PILOT, [kerb, floor]);
			q = s.pilot;
			if (s.landed) heard = true;
		}
		expect(heard).toBe(false);
	});

	it('crouched, the head and the eye come down, and it moves slowly, never sprinting', () => {
		const down = go(at(), { ...STAND_STILL, crouch: true }, 0.5).pilot;
		expect(down.crouch).toBeGreaterThan(0.95);
		const standing = lookFrom(at(), PILOT).head.y;
		const crouched = lookFrom(down, PILOT).head.y;
		expect(standing - crouched).toBeGreaterThan(0.5);
		const sneak = go(down, { ...run(1, 0, true), crouch: true }, 2).pilot;
		expect(sneak.position.z).toBeLessThan(PILOT.crouchSpeed * 2 + 0.01);
		expect(sneak.position.z).toBeGreaterThan(PILOT.crouchSpeed * 1.5);
		// Let go, it stands again.
		const up = go(sneak, STAND_STILL, 0.5).pilot;
		expect(up.crouch).toBeLessThan(0.05);
	});

	it('crouched, it passes under a bar that stops it standing', () => {
		// A beam 1.3 m up, 2 m ahead: in the way of a standing body, not a crouched one.
		const beam = box({ x: 0, y: 1.3 + 0.5, z: 2.5 }, { x: 5, y: 0.5, z: 0.3 });
		const standing = go(at(), run(), 1.5, [floor, beam]).pilot;
		expect(standing.position.z).toBeLessThan(2.5);
		const crouched = go(at(), { ...run(), crouch: true }, 3, [floor, beam]).pilot;
		expect(crouched.position.z).toBeGreaterThan(3.5);
	});
});

describe('the cycle keeps pace with the feet (#521)', () => {
	it('shortens the stride crouched, so the legs cycle faster per metre', () => {
		expect(strideLengthAt(0, PILOT)).toBe(PILOT.strideLength);
		expect(strideLengthAt(0, PILOT, 1)).toBe(PILOT.strideLength);
		expect(strideLengthAt(1, PILOT)).toBe(PILOT.crouchStrideLength);
		expect(PILOT.crouchStrideLength).toBeLessThan(PILOT.strideLength * 0.6);
		expect(strideLengthAt(0.5, PILOT)).toBeCloseTo(
			(PILOT.strideLength + PILOT.crouchStrideLength) / 2,
			9
		);
	});

	it('advances the cycle by the metres covered over the stride length, standing or crouched', () => {
		const start = createPilot({ x: 0, y: 0, z: 0 }, 0);
		const warm = go(start, run(), 1).pilot;
		const jog = go(warm, run(), 1).pilot;
		const down = go(start, { ...STAND_STILL, crouch: true }, 0.5).pilot;
		const sneak = go(down, { ...run(), crouch: true }, 2).pilot;
		const metres = (p: Pilot, from: Pilot) =>
			Math.hypot(p.position.x - from.position.x, p.position.z - from.position.z);
		expect((jog.stride - warm.stride) / metres(jog, warm)).toBeCloseTo(1 / PILOT.strideLength, 2);
		expect((sneak.stride - down.stride) / metres(sneak, down)).toBeCloseTo(
			1 / PILOT.crouchStrideLength,
			1
		);
		// Backing up counts the same: the rig turns the cycle round (pilotRig travel).
		const back = go(down, { ...run(-1), crouch: true }, 0.2).pilot;
		expect(back.stride).toBeGreaterThan(down.stride);
	});

	it('steps short walking slowly and long at a jog, the stride growing with the pace (#541)', () => {
		expect(strideLengthAt(0, PILOT, 0)).toBe(PILOT.walkStrideLength);
		let last = 0;
		for (let g = 0; g <= 1; g += 0.05) {
			const length = strideLengthAt(0, PILOT, g);
			expect(length).toBeGreaterThan(last);
			last = length;
		}
		// At a slow walk the cycle counts the walk's stride, not the jog's.
		const start = createPilot({ x: 0, y: 0, z: 0 }, 0);
		const warm = go(start, run(0.2), 1).pilot;
		const walk = go(warm, run(0.2), 1).pilot;
		const metres = Math.hypot(walk.position.x - warm.position.x, walk.position.z - warm.position.z);
		expect((walk.stride - warm.stride) / metres).toBeCloseTo(
			1 / strideLengthAt(0, PILOT, walk.gait),
			3
		);
		expect(strideLengthAt(0, PILOT, walk.gait)).toBeLessThan(0.7);
	});
});

describe('riding a lift car (#634)', () => {
	it('stands on the car’s floor wherever it is, still, looking round, and never walks or jumps off', () => {
		let pilot: Pilot = { ...createPilot({ x: 3, y: 0, z: 4 }, 1), vx: 2, vz: 1, gait: 0.8 };
		const pushing: FootIntent = {
			forward: 1,
			right: 1,
			turn: 0.1,
			tilt: 0.05,
			sprint: true,
			jump: true,
			crouch: true
		};
		for (let i = 0; i < 60; i++) pilot = ridePilot(pilot, pushing, 0.1 * i, STEP_MS, PILOT);
		expect(pilot.position).toEqual({ x: 3, y: 5.9, z: 4 });
		expect(pilot).toMatchObject({ vx: 0, vz: 0, vy: 0, grounded: true, facing: 1 });
		expect(pilot.gait).toBeLessThan(0.05);
		expect(pilot.crouch ?? 0).toBe(0);
		// The look turns with the mouse; the pitch keeps to its limits.
		expect(pilot.yaw).toBeCloseTo(createPilot({ x: 0, y: 0, z: 0 }, 1 + 6).yaw - 2 * Math.PI, 6);
		expect(pilot.pitch).toBe(PILOT.pitchMax);
	});
});
