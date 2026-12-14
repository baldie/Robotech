import { describe, expect, it } from 'vitest';
import { crushAt, pickShotCrush } from './crushPose';
import { Breakables, wreckOf } from './breakables';
import type { Placement } from './dressing';

describe('?shotcrush= (#1335)', () => {
	it('reads near, or a spot on plan, and nothing else', () => {
		expect(pickShotCrush('')).toBeNull();
		expect(pickShotCrush('?shotcrush=near')).toBe('near');
		expect(pickShotCrush('?shotcrush=-719.4:64.3')).toEqual({ x: -719.4, z: 64.3 });
		expect(pickShotCrush('?shotcrush=1:2:3')).toBeNull();
		expect(pickShotCrush('?shotcrush=x:2')).toBeNull();
		expect(pickShotCrush('?shotcrush=yes')).toBeNull();
	});

	it('lands on the street under the spot, or under the pilot', () => {
		expect(crushAt('near', { x: 3, y: 9, z: -4 })).toEqual({ x: 3, y: 0, z: -4 });
		expect(crushAt({ x: 1, z: 2 }, { x: 3, y: 9, z: -4 })).toEqual({ x: 1, y: 0, z: 2 });
	});

	it('wrecks the car beside it, as a foot would', () => {
		const car: Placement = {
			item: 'rivercars/van',
			x: 1.5,
			y: 0,
			z: 0,
			yaw: 0,
			scale: 1,
			prop: -1
		};
		const b = new Breakables([car], { lowPower: false });
		b.hit('stomp', crushAt('near', { x: 0, y: 0, z: 0 }), 0);
		const s = b.stateOf(car);
		expect(s?.kind).toBe('car');
		expect(wreckOf(s, 10_000)).toBe(1);
	});
});
