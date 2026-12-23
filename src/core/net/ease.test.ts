import { describe, expect, it } from 'vitest';
import { rotateVector } from '../math';
import { flyer } from './predict.checks';
import { easePilot, easePose } from './ease';
import type { Ease } from './predict';

const ease = (over: Partial<Ease>): Ease => ({
	body: 'craft',
	offset: { x: 1, y: 2, z: 3 },
	turn: { x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 },
	facing: 0.5,
	...over
});

describe('a correction drawn (#2432)', () => {
	it('moves and turns the craft by what is left of it, and only the craft', () => {
		const { craft } = flyer(0);
		const drawn = easePose(craft, ease({}));
		const { x, y, z } = craft.position;
		expect(drawn.position).toEqual({ x: x + 1, y: y + 2, z: z + 3 });
		const nose = rotateVector(drawn.orientation, { x: 0, y: 0, z: 1 });
		expect(nose.x).toBeCloseTo(1, 6);
		expect(easePose(craft, null)).toBe(craft);
		expect(easePose(craft, ease({ body: 'foot' }))).toBe(craft);
	});

	it('moves the pilot on foot and in a car', () => {
		const pilot = { position: { x: 0, y: 0, z: 0 }, facing: 1, stride: 7 };
		const drawn = { position: { x: 1, y: 2, z: 3 }, facing: 1.5, stride: 7 };
		expect(easePilot(pilot, ease({ body: 'foot' }))).toEqual(drawn);
		expect(easePilot(pilot, ease({ body: 'car' }))).toEqual(drawn);
		expect(easePilot(pilot, ease({}))).toBe(pilot);
		expect(easePilot(pilot, null)).toBe(pilot);
	});
});
