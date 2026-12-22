import { describe, expect, it } from 'vitest';
import type { ChaseView } from '../camera/chase';
import { createShake, kick, shakeView, settle } from './shake';

const view: ChaseView = {
	eye: { x: 0, y: 8, z: -32 },
	target: { x: 0, y: 0, z: 0 },
	up: { x: 0, y: 1, z: 0 },
	boomOrientation: { x: 0, y: 0, z: 0, w: 1 }
};

describe('camera shake', () => {
	it('leaves the view untouched at rest', () => {
		expect(shakeView(createShake(), view)).toBe(view);
	});

	it('jolts the aim by at most the kicked amplitude, then decays to nothing', () => {
		let shake = kick(createShake(), 1.5);
		let peak = 0;
		for (let i = 0; i < 6; i++) {
			shake = settle(shake, 16, 0.25);
			const shaken = shakeView(shake, view);
			const offset = Math.hypot(shaken.target.x, shaken.target.y, shaken.target.z);
			peak = Math.max(peak, offset);
			expect(offset).toBeLessThanOrEqual(1.5);
			expect(shaken.eye).toEqual(view.eye);
		}
		expect(peak).toBeGreaterThan(0.3);
		shake = settle(shake, 2000, 0.25);
		expect(shakeView(shake, view)).toBe(view);
	});

	it('keeps the stronger of two overlapping kicks', () => {
		const hard = kick(createShake(), 2);
		expect(kick(hard, 0.5).amplitude).toBe(2);
		expect(kick(kick(createShake(), 0.5), 2).amplitude).toBe(2);
	});

	it('does not mutate the view it shakes', () => {
		const copy = structuredClone(view);
		shakeView(settle(kick(createShake(), 1), 16, 0.25), view);
		expect(view).toEqual(copy);
	});
});
