import { describe, expect, it } from 'vitest';
import type { FlightState } from '../flight/model';
import { STEP_MS } from '../loop';
import {
	add,
	dot,
	length,
	multiply,
	rotateVector,
	scale,
	sub,
	type Quat,
	type Vec3
} from '../math';
import {
	autopilotRoute,
	defaultAutopilotTuning,
	engageAutopilot,
	inBreachCone,
	pickAutopilot,
	stepAutopilot,
	type Autopilot
} from './autopilot';
import { NEW_SDF1_LAYOUT, crossedPortal } from './breach';
import { pointAt, tangentAt } from './path';
import { lookRotation } from './sequencer';

const { breach: SDF1_BREACH } = NEW_SDF1_LAYOUT;

const tuning = defaultAutopilotTuning;
const { center: C, normal: N, up: U } = SDF1_BREACH;
const SIDE = { x: N.y * U.z - N.z * U.y, y: N.z * U.x - N.x * U.z, z: N.x * U.y - N.y * U.x };
/** A point `out` metres in front of the breach, `across` to the side and `high` up. */
const at = (out: number, across = 0, high = 0): Vec3 =>
	add(add(add(C, scale(N, out)), scale(SIDE, across)), scale(U, high));
/** A direction in the breach's frame: `out` along its normal, `high` up it, `across` to the side. */
const local = (out: number, high: number, across: number): Vec3 =>
	add(add(scale(N, out), scale(U, high)), scale(SIDE, across));
const inward = lookRotation(scale(N, -1));
const outward = lookRotation(N);
const craft = (position: Vec3, orientation: Quat = inward, speed = 150): FlightState => ({
	position,
	orientation,
	speed
});
const forward = (q: Quat) => rotateVector(q, { x: 0, y: 0, z: 1 });

describe('pickAutopilot', () => {
	it('is on by default (#302, David’s verdict on #215)', () => {
		expect(pickAutopilot('')).toEqual(defaultAutopilotTuning);
		expect(pickAutopilot('?autopilot=on')).toEqual(defaultAutopilotTuning);
		expect(pickAutopilot('?intro=0&autopilot=ON')).toEqual(defaultAutopilotTuning);
	});

	it('keeps ?autopilot=off as a debug kill switch, unless ?arrival=on asks for it', () => {
		expect(pickAutopilot('?autopilot=off')).toBeNull();
		expect(pickAutopilot('?autopilot=OFF')).toBeNull();
		expect(pickAutopilot('?autopilot=off&arrival=on')).toEqual(defaultAutopilotTuning);
	});
});

describe('the trigger cone', () => {
	it('fires on the axis, heading in, inside the range', () => {
		expect(inBreachCone(craft(at(300)), SDF1_BREACH, tuning)).toBe(true);
		expect(inBreachCone(craft(at(tuning.range - 1)), SDF1_BREACH, tuning)).toBe(true);
		expect(inBreachCone(craft(at(5)), SDF1_BREACH, tuning)).toBe(true);
	});

	it('does not fire beyond the range or behind the plane', () => {
		expect(inBreachCone(craft(at(tuning.range + 1)), SDF1_BREACH, tuning)).toBe(false);
		expect(inBreachCone(craft(at(-5)), SDF1_BREACH, tuning)).toBe(false);
	});

	it('widens with distance: no precise spot is needed', () => {
		const tan = Math.tan((tuning.halfAngle * Math.PI) / 180);
		const radius = (out: number) => tuning.apex + out * tan;
		expect(inBreachCone(craft(at(500, radius(500) - 2)), SDF1_BREACH, tuning)).toBe(true);
		expect(inBreachCone(craft(at(500, 0, -(radius(500) - 2))), SDF1_BREACH, tuning)).toBe(true);
		expect(inBreachCone(craft(at(500, radius(500) + 2)), SDF1_BREACH, tuning)).toBe(false);
		// Close in, the cone is no wider than the hole, so the route never clips its lip.
		expect(inBreachCone(craft(at(10, 30)), SDF1_BREACH, tuning)).toBe(false);
	});

	it('does not take control from a craft flying away from the breach', () => {
		expect(inBreachCone(craft(at(300), outward), SDF1_BREACH, tuning)).toBe(false);
		// Flying across the front at an angle still closing on it is enough.
		const slant = lookRotation(local(-0.5, 0, 0.866));
		expect(inBreachCone(craft(at(300), slant), SDF1_BREACH, tuning)).toBe(true);
	});
});

describe('the route in', () => {
	const from = craft(at(450, 120, -60), lookRotation(local(-0.8, 0.1, -0.59)));
	const path = autopilotRoute(from, SDF1_BREACH, tuning);

	it('starts where the craft is, along its nose', () => {
		expect(length(sub(pointAt(path, 0), from.position))).toBeLessThan(1e-6);
		expect(dot(tangentAt(path, 0), forward(from.orientation))).toBeGreaterThan(0.999);
	});

	it('passes through the centre of the opening along its normal, and ends inside', () => {
		const nearest = Math.min(...path.samples.map((p) => length(sub(p, C))));
		expect(nearest).toBeLessThan(1e-6);
		const end = pointAt(path, path.total);
		expect(dot(sub(end, C), N)).toBeCloseTo(-tuning.inside, 6);
		expect(dot(tangentAt(path, path.total), N)).toBeLessThan(-0.999);
	});

	it('crosses the portal through the opening, once', () => {
		let crossings = 0;
		for (let i = 1; i < path.samples.length; i++) {
			if (crossedPortal(SDF1_BREACH, path.samples[i - 1]!, path.samples[i]!)) crossings++;
		}
		expect(crossings).toBe(1);
	});
});

describe('flying the route', () => {
	it('flies the craft in on its own, keeping to the floor speed at most', () => {
		const start = craft(at(400, 80, 40), inward, 50);
		let pilot = engageAutopilot(start, SDF1_BREACH, tuning);
		let state = start;
		let crossedAt = -1;
		for (let i = 0; i < 60 * 15 && crossedAt < 0; i++) {
			const next = stepAutopilot(pilot, state, STEP_MS, tuning);
			const moved = length(sub(next.craft.position, state.position));
			expect(moved).toBeLessThanOrEqual((tuning.speedFloor * STEP_MS) / 1000 + 1e-6);
			if (crossedPortal(SDF1_BREACH, state.position, next.craft.position)) crossedAt = i;
			pilot = next.autopilot;
			state = next.craft;
		}
		expect(crossedAt).toBeGreaterThan(0);
		// Nose along the run-in by the time it is through.
		expect(dot(forward(state.orientation), N)).toBeLessThan(-0.95);
		expect(state.speed).toBeCloseTo(tuning.speedFloor, 0);
	});

	it('ramps a slow craft up to the floor speed rather than jumping to it (#234 review)', () => {
		const start = craft(at(400), inward, 40);
		let pilot = engageAutopilot(start, SDF1_BREACH, tuning);
		const first = stepAutopilot(pilot, start, STEP_MS, tuning);
		const dt = STEP_MS / 1000;
		expect(length(sub(first.craft.position, start.position))).toBeLessThanOrEqual((40 + 5) * dt);
		let state = first.craft;
		pilot = first.autopilot;
		let last = state.speed;
		for (let i = 0; i < 60 * 3; i++) {
			({ autopilot: pilot, craft: state } = stepAutopilot(pilot, state, STEP_MS, tuning));
			expect(state.speed).toBeGreaterThanOrEqual(last);
			expect(state.speed - last).toBeLessThan(5);
			last = state.speed;
		}
		expect(state.speed).toBeGreaterThan(tuning.speedFloor - 1);
		expect(state.speed).toBeLessThanOrEqual(tuning.speedFloor);
	});

	it('keeps a faster craft at its own speed', () => {
		const start = craft(at(400), inward, 260);
		const pilot = engageAutopilot(start, SDF1_BREACH, tuning);
		expect(stepAutopilot(pilot, start, STEP_MS, tuning).craft.speed).toBe(260);
	});

	it('never crabs: the nose stays on the route, or a craft too far off it is not taken (#234 review)', () => {
		const angle = (deg: number) => {
			const r = (deg * Math.PI) / 180;
			// Off the inward normal towards the centre: the craft sits at +across.
			return lookRotation(add(scale(N, -Math.cos(r)), scale(SIDE, -Math.sin(r))));
		};
		const noseOff = (state: FlightState, pilot: Autopilot) => {
			const t = tangentAt(pilot.path, Math.min(pilot.travelled, pilot.path.total));
			return (Math.acos(Math.min(1, dot(forward(state.orientation), t))) * 180) / Math.PI;
		};
		for (const deg of [0, 30, 50, 80]) {
			const start = craft(at(5, 10), angle(deg));
			if (!inBreachCone(start, SDF1_BREACH, tuning)) continue;
			let pilot = engageAutopilot(start, SDF1_BREACH, tuning);
			let state = start;
			for (let i = 0; i < 60 * 2; i++) {
				({ autopilot: pilot, craft: state } = stepAutopilot(pilot, state, STEP_MS, tuning));
				expect(noseOff(state, pilot)).toBeLessThan(30);
			}
		}
		expect(inBreachCone(craft(at(5, 10), angle(80)), SDF1_BREACH, tuning)).toBe(false);
		expect(inBreachCone(craft(at(300), angle(40)), SDF1_BREACH, tuning)).toBe(true);
	});

	it('flies straight on past the end of the route', () => {
		const start = craft(at(50));
		let pilot = engageAutopilot(start, SDF1_BREACH, tuning);
		let state = start;
		for (let i = 0; i < 60 * 5; i++)
			({ autopilot: pilot, craft: state } = stepAutopilot(pilot, state, STEP_MS, tuning));
		expect(dot(sub(state.position, C), N)).toBeLessThan(-tuning.inside - 100);
		expect(length(sub(state.position, at(dot(sub(state.position, C), N))))).toBeLessThan(1e-3);
	});

	it('levels the wings without a snap', () => {
		// Rolled 90 degrees on the axis: the nose already points in.
		const roll = { x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 };
		const start = craft(at(400), multiply(inward, roll));
		const pilot = engageAutopilot(start, SDF1_BREACH, tuning);
		const one = stepAutopilot(pilot, start, STEP_MS, tuning).craft;
		const up = (s: FlightState) => rotateVector(s.orientation, { x: 0, y: 1, z: 0 });
		// One step turns it a little, not all the way.
		expect(dot(up(one), up(start))).toBeGreaterThan(0.95);
		let state = start;
		let p = pilot;
		for (let i = 0; i < 60 * 2; i++)
			({ autopilot: p, craft: state } = stepAutopilot(p, state, STEP_MS, tuning));
		expect(up(state).y).toBeGreaterThan(0.99);
	});
});
