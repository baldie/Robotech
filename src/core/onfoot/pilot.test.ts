import { describe, expect, it } from 'vitest';
import { box, type Box } from '../collision/proxy';
import { STEP_MS } from '../loop';
import {
	createPilot,
	footTuning,
	lookFrom,
	pickFootFeel,
	PILOT,
	PILOT_CLASSIC,
	ridePilot,
	STAND_STILL,
	stepPilot,
	strideLengthAt,
	turnBetween,
	type FootIntent,
	type Pilot,
	type PilotTuning
} from './pilot';
import { strafeHop } from './strafeHop';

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

/**
 * Quake III's movement (#1008), at 1 unit = 1 inch: friction 6, accelerate 10,
 * stop speed 2.5 m/s, air accelerate 1, gravity 20, jump 6.8 m/s. The
 * spike's reference figures (#1008's report, section 9), regenerated here
 * from `stepPilot` itself at the run's 60 Hz.
 */
describe('Quake III feel on foot (#1008)', () => {
	const big: Box = box({ x: 0, y: -1, z: 0 }, { x: 5000, y: 1, z: 5000 });
	const at = () => createPilot({ x: 0, y: 0, z: 0 }, 0);
	const speed = (p: Pilot) => Math.hypot(p.vx, p.vz);
	const step = (p: Pilot, intent: FootIntent, tuning: PilotTuning = PILOT, dtMs = STEP_MS) =>
		stepPilot(p, intent, dtMs, tuning, [big]);
	const sprinting = { ...run(1, 0, true) };
	/** Steps until `done`, at most `most`: how many it took, and the pilot then. */
	function until(p: Pilot, intent: FootIntent, done: (p: Pilot) => boolean, most = 600) {
		let n = 0;
		while (!done(p) && n < most) {
			p = step(p, intent).pilot;
			n++;
		}
		return { n, pilot: p };
	}
	const atSprint = () => until(at(), sprinting, (p) => speed(p) >= PILOT.sprint).pilot;

	it('ships Quake’s feel; ?footfeel=off is the movement before it', () => {
		expect(PILOT.feel).toBe('quake');
		expect(pickFootFeel('')).toBe('quake');
		expect(pickFootFeel('?footfeel=off')).toBe('classic');
		expect(pickFootFeel('?footfeel=classic')).toBe('classic');
		expect(footTuning('classic')).toBe(PILOT_CLASSIC);
		expect(footTuning('quake')).toBe(PILOT);
	});

	it('sprints off the line: over half speed in 4 steps, exactly a sprint at step 9 (0.15 s), 0.81 m on', () => {
		let p = at();
		for (let i = 0; i < 4; i++) p = step(p, sprinting).pilot;
		expect(speed(p)).toBeGreaterThan(PILOT.sprint / 2);
		const off = until(at(), sprinting, (q) => speed(q) >= PILOT.sprint - 1e-9);
		expect(off.n).toBe(9);
		expect(off.pilot.position.z).toBeCloseTo(0.81, 2);
		// Exactly the wished speed, not 99% of it.
		const on = go(off.pilot, sprinting, 1, [big]).pilot;
		expect(Math.abs(speed(on) - PILOT.sprint)).toBeLessThan(1e-9);
	});

	it('jogs off at a jog by step 10 (0.167 s)', () => {
		expect(until(at(), run(), (q) => speed(q) >= PILOT.jog - 1e-9).n).toBe(10);
	});

	it('stops dead: from a sprint in 22 steps (0.37 s) over 1.09 m, from a jog in 17 over 0.59 m', () => {
		const fast = atSprint();
		const stop = until(fast, STAND_STILL, (q) => speed(q) === 0);
		expect(stop.n).toBe(22);
		expect(stop.pilot.position.z - fast.position.z).toBeCloseTo(1.09, 1);
		const jog = until(at(), run(), (q) => speed(q) >= PILOT.jog - 1e-9).pilot;
		const halt = until(jog, STAND_STILL, (q) => speed(q) === 0);
		expect(halt.n).toBe(17);
		expect(halt.pilot.position.z - jog.position.z).toBeCloseTo(0.59, 1);
	});

	it('snaps round: from a sprint to 90% the other way in 0.2 s', () => {
		const back = until(atSprint(), run(-1, 0, true), (q) => q.vz <= -0.9 * PILOT.sprint);
		expect(back.n * STEP_MS).toBeLessThanOrEqual(200 + 1e-6);
	});

	it('crouched, it reaches the crouch’s pace in under 0.3 s, under the stop speed', () => {
		const down = go(at(), { ...STAND_STILL, crouch: true }, 0.5, [big]).pilot;
		const sneak = until(
			down,
			{ ...run(1), crouch: true },
			(q) => speed(q) >= PILOT.crouchSpeed - 1e-9
		);
		expect(sneak.n * STEP_MS).toBeLessThan(300);
	});

	it('hops 1.16 m and is down in 41 steps (0.68 s), landing at 6.8 m/s', () => {
		let s = step(at(), { ...STAND_STILL, jump: true });
		let p = s.pilot;
		let n = 1;
		let top = 0;
		let landed: number | null = null;
		while (!p.grounded && n < 200) {
			s = step(p, STAND_STILL);
			p = s.pilot;
			top = Math.max(top, p.position.y);
			landed = s.landed ?? landed;
			n++;
		}
		expect(top).toBeGreaterThan(1.1);
		expect(top).toBeLessThan(1.17);
		expect(n).toBe(41);
		expect(landed).toBeCloseTo(6.8, 0);
		expect(landed!).toBeGreaterThan(PILOT.landSpeed);
		expect(landed!).toBeLessThan(PILOT.landFull);
	});

	it('keeps its speed through the air: a sprint jump let go lands at a sprint, 5.8 m on', () => {
		const fast = atSprint();
		const push = step(fast, { ...STAND_STILL, jump: true });
		expect(push.jumped).toBe(true);
		// No friction on the step it jumps.
		expect(speed(push.pilot)).toBeCloseTo(PILOT.sprint, 9);
		const down = until(push.pilot, STAND_STILL, (q) => q.grounded).pilot;
		expect(speed(down)).toBeCloseTo(PILOT.sprint, 9);
		expect(down.position.z - fast.position.z).toBeCloseTo(5.8, 1);
	});

	it('steers a little in the air: a standing jump held forward lands at 5.8 m/s sprinting, 3.6 jogging', () => {
		for (const [sprint, want] of [
			[true, 5.8],
			[false, 3.55]
		] as const) {
			const p = step(at(), { ...run(1, 0, sprint), jump: true }).pilot;
			const down = until(p, run(1, 0, sprint), (q) => q.grounded).pilot;
			expect(speed(down)).toBeCloseTo(want, 1);
		}
		// A sprint jump with the stick pulled back is still going forward when it lands.
		const p = step(atSprint(), { ...run(-1, 0, true), jump: true }).pilot;
		const down = until(p, run(-1, 0, true), (q) => q.grounded).pilot;
		expect(down.vz).toBeGreaterThan(2);
	});

	it('keeps a jump pressed in the air for 0.1 s: 5 steps before landing jumps, 10 does not', () => {
		const up = step(at(), { ...STAND_STILL, jump: true }).pilot;
		// The step it lands on, with nothing pressed.
		const fall = until(up, STAND_STILL, (q) => q.grounded).n;
		const pressAt = (before: number) => {
			let p = up;
			let jumped = false;
			for (let i = 1; i <= fall + 3; i++) {
				const s = step(p, { ...STAND_STILL, jump: i === fall - before });
				p = s.pilot;
				if (s.jumped) jumped = true;
				if (s.jumped) expect(i).toBe(fall + 1);
			}
			return jumped;
		};
		expect(pressAt(5)).toBe(true);
		expect(pressAt(0)).toBe(true);
		expect(pressAt(10)).toBe(false);
	});

	it('gains speed strafe-jumping, as in Quake (David, 2026-12-12)', () => {
		const hop = strafeHop(PILOT, [big], 10);
		expect(hop.hops).toBeGreaterThan(10);
		// Faster every second it keeps it up, well past a sprint.
		for (let i = 1; i < hop.perSecond.length; i++)
			expect(hop.perSecond[i]!).toBeGreaterThan(hop.perSecond[i - 1]!);
		expect(hop.perSecond[0]!).toBeGreaterThan(PILOT.sprint * 1.5);
		expect(hop.top).toBeGreaterThan(PILOT.sprint * 4);
		// The same at 120 Hz: the gain is the step rate's own, as the fixed step makes it.
		const fine = strafeHop(PILOT, [big], 10, { dtMs: 1000 / 120 });
		expect(fine.top / hop.top).toBeGreaterThan(0.98);
		expect(fine.top / hop.top).toBeLessThan(1.02);
	});

	it('never passes a sprint hopping straight ahead, nor running, whatever the stick', () => {
		let p = at();
		let top = 0;
		for (let i = 0; i < 600; i++) {
			p = step(p, { ...sprinting, jump: true }).pilot;
			top = Math.max(top, speed(p));
		}
		expect(top).toBeLessThanOrEqual(PILOT.sprint + 1e-9);
		// On the ground, turning and strafing every way: never past the wished speed.
		let q = at();
		let fastest = 0;
		for (let i = 0; i < 600; i++) {
			const a = i * 0.37;
			q = step(q, {
				forward: Math.cos(a),
				right: Math.sin(a * 1.3),
				turn: 0.05,
				tilt: 0,
				sprint: true
			}).pilot;
			fastest = Math.max(fastest, speed(q));
		}
		expect(fastest).toBeLessThanOrEqual(PILOT.sprint + 1e-9);
	});

	it('runs and jumps the same at 120 Hz as at 60', () => {
		const script = (dtMs: number) => {
			let p = at();
			let top = 0;
			for (let t = 0; t < 2000 - 1e-6; t += dtMs) {
				p = step(p, { ...run(1, 0.3, true), jump: t >= 500 && t < 500 + dtMs }, PILOT, dtMs).pilot;
				top = Math.max(top, p.position.y);
			}
			return { p, top };
		};
		const a = script(STEP_MS);
		const b = script(STEP_MS / 2);
		const da = Math.hypot(a.p.position.x, a.p.position.z);
		const db = Math.hypot(b.p.position.x, b.p.position.z);
		expect(Math.abs(da - db) / da).toBeLessThan(0.02);
		expect(Math.abs(a.top - b.top) / a.top).toBeLessThan(0.01);
	});

	it('meets a thin wall at speed in a substep, never passing it', () => {
		const wall = box({ x: 0, y: 2, z: 3 }, { x: 20, y: 2, z: 0.05 });
		for (const v of [9, 18, 30, 60, 120]) {
			for (const z0 of [1.9, 2.1, 2.35, 2.55]) {
				const p = { ...createPilot({ x: 0, y: 0, z: z0 }, 0), vz: v, grounded: false };
				const out = go(p, STAND_STILL, 0.3, [big, wall]).pilot;
				expect(out.position.z, `${v} m/s from ${z0}`).toBeLessThanOrEqual(
					3 - 0.05 - PILOT.radius + 1e-6
				);
			}
		}
	});

	it('hard falls find the floor as ground, never as a wall to be pushed off', () => {
		const slab = box({ x: 0, y: -0.15, z: 0 }, { x: 10, y: 0.15, z: 10 });
		for (const h of [10, 40, 120]) {
			const out = go(createPilot({ x: 0, y: h, z: 0 }, 0), STAND_STILL, 6, [slab]);
			expect(out.pilot.position).toEqual({ x: 0, y: 0, z: 0 });
			expect(out.pilot.grounded).toBe(true);
		}
	});
});

describe('the classic feel, ?footfeel=off (#1008): the movement before it, unchanged', () => {
	const at = () => createPilot({ x: 0, y: 0, z: 0 }, 0);
	const speed = (p: Pilot) => Math.hypot(p.vx, p.vz);

	it('eases toward the stick: 90% of a jog in 0.23 s, never quite there', () => {
		let p = at();
		for (let i = 0; i < 14; i++) p = stepPilot(p, run(), STEP_MS, PILOT_CLASSIC, [floor]).pilot;
		expect(speed(p) / PILOT.jog).toBeGreaterThan(0.89);
		expect(speed(p) / PILOT.jog).toBeLessThan(0.92);
		const on = go(p, run(), 2, [floor], PILOT_CLASSIC).pilot;
		expect(speed(on)).toBeLessThan(PILOT.jog);
	});

	it('floats a 1.12 m hop for 0.97 s, and brakes in the air with the stick let go', () => {
		let p = stepPilot(at(), { ...STAND_STILL, jump: true }, STEP_MS, PILOT_CLASSIC, [floor]).pilot;
		let n = 1;
		let top = 0;
		while (!p.grounded) {
			p = stepPilot(p, STAND_STILL, STEP_MS, PILOT_CLASSIC, [floor]).pilot;
			top = Math.max(top, p.position.y);
			n++;
		}
		expect(top).toBeCloseTo(1.12, 2);
		expect(n * STEP_MS).toBeGreaterThan(950);
		expect(n * STEP_MS).toBeLessThan(980);
		// A sprint jump let go keeps about a fifth of its speed.
		let q = go(at(), run(1, 0, true), 2, [floor], PILOT_CLASSIC).pilot;
		q = stepPilot(q, { ...STAND_STILL, jump: true }, STEP_MS, PILOT_CLASSIC, [floor]).pilot;
		while (!q.grounded) q = stepPilot(q, STAND_STILL, STEP_MS, PILOT_CLASSIC, [floor]).pilot;
		expect(speed(q) / PILOT.sprint).toBeLessThan(0.3);
	});

	it('loses a jump pressed in the air, as before', () => {
		let p = stepPilot(at(), { ...STAND_STILL, jump: true }, STEP_MS, PILOT_CLASSIC, [floor]).pilot;
		let jumped = false;
		for (let i = 0; i < 120; i++) {
			const s = stepPilot(
				p,
				{ ...STAND_STILL, jump: !p.grounded && i > 40 && i < 50 },
				STEP_MS,
				PILOT_CLASSIC,
				[floor]
			);
			p = s.pilot;
			if (s.jumped) jumped = true;
		}
		expect(jumped).toBe(false);
	});
});

describe('a ceiling stops a rising head (#1137)', () => {
	// A slab whose underside is 2.4 m up: a metre's jump puts the head (1.6) into it.
	const slab: Box = box({ x: 0, y: 2.6, z: 0 }, { x: 1.8, y: 0.2, z: 1.8 });

	it.each([PILOT, PILOT_CLASSIC].map((t) => [t.feel, t] as const))(
		'%s: jumping under it, the pilot stops under it and comes down where they jumped',
		(_, tuning) => {
			let p = createPilot({ x: 0.4, y: 0, z: -0.3 }, 0);
			p = stepPilot(p, { ...STAND_STILL, jump: true }, STEP_MS, tuning, [floor, slab]).pilot;
			let top = 0;
			for (let n = 0; n < 120; n++) {
				p = stepPilot(p, STAND_STILL, STEP_MS, tuning, [floor, slab]).pilot;
				top = Math.max(top, p.position.y);
				// Never shoved sideways out from under it.
				expect(Math.hypot(p.position.x - 0.4, p.position.z + 0.3)).toBeLessThan(1e-9);
			}
			expect(top).toBeLessThanOrEqual(2.4 - tuning.headroom + 1e-9);
			expect(top).toBeGreaterThan(0.6);
			expect(p.grounded).toBe(true);
			expect(p.position.y).toBe(0);
		}
	);

	it('a ceiling the head starts above, or a wall beside, is not one', () => {
		const wall: Box = box({ x: 1.5, y: 1.5, z: 0 }, { x: 0.1, y: 1.5, z: 2 });
		let p = createPilot({ x: 1.15, y: 0, z: 0 }, 0);
		p = stepPilot(p, { ...STAND_STILL, jump: true }, STEP_MS, PILOT, [floor, wall]).pilot;
		let top = 0;
		for (let n = 0; n < 30; n++) {
			p = stepPilot(p, STAND_STILL, STEP_MS, PILOT, [floor, wall]).pilot;
			top = Math.max(top, p.position.y);
		}
		expect(top).toBeGreaterThan(0.9);
	});
});
