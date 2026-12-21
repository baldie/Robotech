// Car hop (#2404): the falloff from a footfall, the spring's shape, and hops never stacking.
import { describe, expect, it } from 'vitest';
import { CAR_HOP, CarHops, craftHopWeight, hopAmp, hopAt, hopReach, pickCarHop } from './carHop';

const foot = { x: 0, y: 0, z: 0 };
const at = (x: number, y = 0) => ({ x, y, z: 0 });

describe('car hop falloff (#2404)', () => {
	it("lifts a car beside the foot a hand's width, the nearest the most, none past its reach", () => {
		expect(hopAmp(foot, at(0))).toBeCloseTo(CAR_HOP.lift);
		const near = hopAmp(foot, at(3));
		const far = hopAmp(foot, at(10));
		expect(near).toBeGreaterThan(far);
		expect(far).toBeGreaterThan(0);
		expect(hopAmp(foot, at(CAR_HOP.reach))).toBe(0);
		expect(hopAmp(foot, at(40))).toBe(0);
	});

	it('reaches further and lifts higher for heavier feet, never past the most', () => {
		expect(hopReach(CAR_HOP.giant)).toBeGreaterThan(hopReach(1));
		expect(hopAmp(foot, at(18), CAR_HOP.giant)).toBeGreaterThan(0);
		expect(hopAmp(foot, at(0), 50)).toBe(CAR_HOP.liftMost);
		expect(hopReach(50)).toBe(CAR_HOP.reach * CAR_HOP.reachMost);
	});

	it('shakes no car off its level: a foot on a roof above the street', () => {
		expect(hopAmp({ x: 0, y: 20, z: 0 }, at(1))).toBe(0);
	});

	it("weighs a landing on the VF-1's feet more than a step, by its thud", () => {
		expect(craftHopWeight(null)).toBe(1);
		expect(craftHopWeight(0.55)).toBe(1);
		expect(craftHopWeight(1)).toBe(1 + CAR_HOP.landBoost);
	});

	it('is off unless asked for (Experimental)', () => {
		expect(pickCarHop('')).toBe(false);
		expect(pickCarHop('?carhop=on')).toBe(true);
		expect(pickCarHop('?carhop=off')).toBe(false);
	});
});

describe('the hop itself (#2404)', () => {
	it('jolts up to its peak, never sinks into the street, and settles', () => {
		let peak = 0;
		for (let t = 0; t <= CAR_HOP.settleS + 0.1; t += 0.005) {
			const { lift } = hopAt(t, 0.1);
			expect(lift).toBeGreaterThanOrEqual(0);
			peak = Math.max(peak, lift);
		}
		expect(peak).toBeCloseTo(0.1, 2);
		// Up within the first fifth of a second, still by the time it settles.
		expect(hopAt(0.1, 0.1).lift).toBeGreaterThan(0.05);
		expect(hopAt(CAR_HOP.settleS - 0.01, 0.1).lift).toBeLessThan(0.005);
		expect(hopAt(CAR_HOP.settleS, 0.1)).toEqual({ lift: 0, roll: 0 });
	});

	it('rocks once, both ways, a tiny roll', () => {
		const rolls = Array.from({ length: 120 }, (_, i) => hopAt(i * 0.005, CAR_HOP.lift).roll);
		expect(Math.max(...rolls)).toBeGreaterThan(0);
		expect(Math.min(...rolls)).toBeLessThan(0);
		expect(Math.max(...rolls.map(Math.abs))).toBeLessThanOrEqual(CAR_HOP.roll + 1e-9);
	});

	it('never stacks: a walk does not pump a car higher', () => {
		const hops = new CarHops<string>();
		expect(hops.kick('car', 0.1, 1)).toBe(true);
		hops.step(0.05);
		// A weaker step while it is still up: ignored.
		expect(hops.kick('car', 0.05, 1)).toBe(false);
		// A stronger one restarts it.
		expect(hops.kick('car', 0.12, -1)).toBe(true);
		hops.step(0.1);
		expect(hops.at('car')!.lift).toBeLessThanOrEqual(0.12 + 1e-9);
	});

	it('goes still once settled, or stopped, or on a new run', () => {
		const hops = new CarHops<string>();
		hops.kick('a', 0.1, 1);
		hops.kick('b', 0.1, 1);
		expect(hops.stop('b')).toBe(true);
		expect(hops.at('b')).toBeNull();
		expect(hops.step(CAR_HOP.settleS)).toEqual(['a']);
		expect(hops.size).toBe(0);
		hops.kick('c', 0.1, 1);
		expect(hops.reset()).toEqual(['c']);
		expect(hops.size).toBe(0);
	});
});
