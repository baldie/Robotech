import { describe, expect, it } from 'vitest';
import { rotateVector, type Quat } from '../math';
import type { FlightState } from './model';
import { defaultGravity, pickGravity, stepGravity, support } from './gravity';

const LEVEL: Quat = { x: 0, y: 0, z: 0, w: 1 };
/** Rolled about the nose (+Z) by `deg`. */
const rolled = (deg: number): Quat => {
	const h = (deg * Math.PI) / 360;
	return { x: 0, y: 0, z: Math.sin(h), w: Math.cos(h) };
};
const craft = (speed: number, orientation: Quat = LEVEL): FlightState => ({
	position: { x: 0, y: 300, z: 0 },
	orientation,
	speed
});
const forward = (s: FlightState) => rotateVector(s.orientation, { x: 0, y: 0, z: 1 });

function fly(state: FlightState, fall: number, ms: number) {
	let s = state;
	let f = fall;
	for (let t = 0; t < ms; t += 10) ({ craft: s, fall: f } = stepGravity(s, f, 10, defaultGravity));
	return { craft: s, fall: f };
}

describe('lift', () => {
	it('carries the whole weight level at cruise', () => {
		expect(support(craft(120), defaultGravity)).toBe(1);
	});

	it('falls short when slow', () => {
		const slow = support(craft(40), defaultGravity);
		expect(slow).toBeGreaterThan(0);
		expect(slow).toBeLessThan(0.5);
	});

	it('is gone on a knife edge and upside down', () => {
		expect(support(craft(120, rolled(90)), defaultGravity)).toBeCloseTo(0, 6);
		expect(support(craft(200, rolled(180)), defaultGravity)).toBe(0);
	});

	it('a moderate bank at cruise still holds', () => {
		expect(support(craft(120, rolled(45)), defaultGravity)).toBe(1);
	});
});

describe('stepGravity', () => {
	it('leaves a level craft at cruise where the flight model put it', () => {
		const { craft: after, fall } = fly(craft(120), 0, 1000);
		expect(after.position.y).toBeCloseTo(300, 6);
		expect(fall).toBe(0);
		expect(forward(after).y).toBeCloseTo(0, 6);
	});

	it('pulls a slow craft down, gathering to a steady sink', () => {
		const { craft: after, fall } = fly(craft(40), 0, 4000);
		// The nose drops as it sinks, which tilts the lift off vertical: the
		// steady sink is the one for the pose it ends in.
		const target = (1 - support(after, defaultGravity)) * defaultGravity.maxFall;
		expect(Math.abs(fall - target)).toBeLessThan(1.5);
		expect(fall).toBeGreaterThan((1 - support(craft(40), defaultGravity)) * defaultGravity.maxFall);
		expect(after.position.y).toBeLessThan(300 - target);
	});

	it('gathers the sink over its settle time, not at once', () => {
		const { fall } = stepGravity(craft(40, rolled(180)), 0, 10, defaultGravity);
		expect(fall).toBeGreaterThan(0);
		expect(fall).toBeLessThan(defaultGravity.maxFall * 0.05);
		const settled = fly(craft(40, rolled(180)), 0, defaultGravity.settleSeconds * 1000).fall;
		expect(settled / defaultGravity.maxFall).toBeCloseTo(1 - Math.exp(-1), 1);
	});

	it('settles a falling craft at cruise: the sink dies away', () => {
		const { craft: after, fall } = fly(craft(120), 15, 3000);
		expect(fall).toBeLessThan(0.1);
		expect(after.position.y).toBeLessThan(300);
		expect(after.position.y).toBeGreaterThan(300 - 15 * defaultGravity.settleSeconds - 1);
	});

	it('drops the nose toward the way it is really going', () => {
		const { craft: after } = fly(craft(60), 0, 2000);
		expect(forward(after).y).toBeLessThan(-0.05);
	});

	it('never changes the speed: that is the throttle', () => {
		expect(fly(craft(60), 0, 1000).craft.speed).toBe(60);
	});

	it('stays finite pointing straight down', () => {
		const down: Quat = { x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 };
		expect(forward(craft(100, down)).y).toBeCloseTo(-1, 6);
		const { craft: after, fall } = fly(craft(100, down), 0, 1000);
		expect(Number.isFinite(after.position.y)).toBe(true);
		expect(Number.isFinite(after.orientation.w)).toBe(true);
		expect(fall).toBeGreaterThan(0);
	});
});

describe('pickGravity', () => {
	it('is on by default', () => {
		expect(pickGravity('')).toEqual(defaultGravity);
	});

	it('?gravity=off turns it off', () => {
		for (const off of ['off', '0', 'false']) expect(pickGravity(`?gravity=${off}`)).toBeNull();
	});

	it('?gravity=<scale> scales the pull', () => {
		const half = pickGravity('?gravity=0.5')!;
		expect(half.maxFall).toBeCloseTo(defaultGravity.maxFall / 2);
		expect(half.liftSpeed).toBeCloseTo(defaultGravity.liftSpeed * Math.SQRT1_2);
	});

	it('ignores nonsense', () => {
		expect(pickGravity('?gravity=banana')).toEqual(defaultGravity);
		expect(pickGravity('?gravity=-2')).toEqual(defaultGravity);
		expect(pickGravity('?gravity=9')).toEqual(defaultGravity);
	});
});
