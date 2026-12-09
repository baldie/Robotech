import { describe, expect, it } from 'vitest';
import { FOE_THRUST, foeBurnAlways, foeThrust } from './foeThrust';

describe('foeThrust (#481)', () => {
	it('burns full whenever it is in the air, moving or hovering', () => {
		expect(foeThrust(true, 50)).toBe(FOE_THRUST.full);
		expect(foeThrust(false, 50)).toBe(FOE_THRUST.full);
	});

	it('on the ground keeps the old rule: full while it moves, low while it stands', () => {
		expect(foeThrust(true, 0)).toBe(FOE_THRUST.full);
		expect(foeThrust(false, 0)).toBe(FOE_THRUST.idle);
		expect(foeThrust(false, FOE_THRUST.airborneAbove)).toBe(FOE_THRUST.idle);
	});

	it('with the kill switch, the old rule in the air too', () => {
		expect(foeThrust(false, 50, false)).toBe(FOE_THRUST.idle);
		expect(foeThrust(true, 50, false)).toBe(FOE_THRUST.full);
	});

	it('reads ?foeburn=off, and is on otherwise', () => {
		expect(foeBurnAlways('?foeburn=off')).toBe(false);
		expect(foeBurnAlways('?foeburn=OFF')).toBe(false);
		expect(foeBurnAlways('')).toBe(true);
		expect(foeBurnAlways('?foeburn=on')).toBe(true);
	});
});
