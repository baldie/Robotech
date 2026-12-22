import { describe, expect, it } from 'vitest';
import { calmed, REDUCED_MOTION_SHAKE } from './shake';

describe('reduced motion quarters every camera shake (#1435)', () => {
	it('leaves a shake alone for a player who has not asked', () => {
		const shake = { amplitude: 0.4, time: 120 };
		expect(calmed(shake, false)).toBe(shake);
	});

	it('quarters it, keeping its phase, for one who has', () => {
		expect(calmed({ amplitude: 0.4, time: 120 }, true)).toEqual({
			amplitude: 0.4 * REDUCED_MOTION_SHAKE,
			time: 120
		});
		expect(REDUCED_MOTION_SHAKE).toBe(0.25);
	});

	it('leaves a still camera still', () => {
		const still = { amplitude: 0, time: 0 };
		expect(calmed(still, true)).toBe(still);
	});
});
