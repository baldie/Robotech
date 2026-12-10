import { describe, expect, it } from 'vitest';
import { chainWeights, mix, topFour, type Chain } from './weights';
import { PILOT_JOINTS } from './skeleton';

/** A leg straight down from a hip at y = 1, knee at 0.6, ankle at 0.1. */
const LEG: Chain = {
	root: 'hips',
	joints: [
		{ bone: 'upper_leg_L', at: { x: 0, y: 1, z: 0 }, normal: { x: 0, y: -1, z: 0 }, blend: 0.05 },
		{ bone: 'lower_leg_L', at: { x: 0, y: 0.6, z: 0 }, normal: { x: 0, y: -1, z: 0 }, blend: 0.04 },
		{ bone: 'foot_L', at: { x: 0, y: 0.1, z: 0 }, normal: { x: 0, y: -1, z: 0 }, blend: 0.02 }
	]
};
const sum = (w: ReadonlyMap<string, number>) => [...w.values()].reduce((s, v) => s + v, 0);

describe('the pilot’s skin weights (#649)', () => {
	it('give a point well inside a bone all to it', () => {
		expect(chainWeights(LEG, { x: 0, y: 1.2, z: 0 })).toEqual(new Map([['hips', 1]]));
		expect(chainWeights(LEG, { x: 0.05, y: 0.8, z: 0 })).toEqual(new Map([['upper_leg_L', 1]]));
		expect(chainWeights(LEG, { x: 0, y: 0.3, z: 0.05 })).toEqual(new Map([['lower_leg_L', 1]]));
		expect(chainWeights(LEG, { x: 0, y: 0.02, z: 0.1 })).toEqual(new Map([['foot_L', 1]]));
	});

	it('share a point on a joint’s plane half and half, easing across it, always summing to one', () => {
		const knee = chainWeights(LEG, { x: 0.05, y: 0.6, z: 0 });
		expect(knee.get('upper_leg_L')).toBeCloseTo(0.5, 6);
		expect(knee.get('lower_leg_L')).toBeCloseTo(0.5, 6);
		let last = 0;
		for (let y = 0.7; y >= 0.5; y -= 0.01) {
			const w = chainWeights(LEG, { x: 0, y, z: 0 });
			expect(sum(w)).toBeCloseTo(1, 9);
			const shin = w.get('lower_leg_L') ?? 0;
			expect(shin).toBeGreaterThanOrEqual(last - 1e-12);
			last = shin;
		}
	});

	it('mix two sets of weights and keep the sum', () => {
		const a = new Map([['hips', 1]] as const);
		const b = new Map([
			['upper_leg_L', 0.5],
			['lower_leg_L', 0.5]
		] as const);
		const m = mix(a, b, 0.5);
		expect(m.get('hips')).toBeCloseTo(0.5);
		expect(m.get('upper_leg_L')).toBeCloseTo(0.25);
		expect(sum(m)).toBeCloseTo(1);
		expect(mix(a, b, 1).has('hips')).toBe(false);
	});

	it('keep the four largest, as joint indices, normalised', () => {
		const w = new Map([
			['hips', 0.1],
			['spine', 0.4],
			['chest', 0.3],
			['neck', 0.15],
			['head', 0.05]
		] as const);
		const four = topFour(w, PILOT_JOINTS);
		expect(four.joints).toEqual(
			['spine', 'chest', 'neck', 'hips'].map((j) => PILOT_JOINTS.indexOf(j as never))
		);
		expect(four.weights.reduce((s, v) => s + v, 0)).toBeCloseTo(1, 6);
		expect(four.weights[0]).toBeCloseTo(0.4 / 0.95, 6);
	});
});
