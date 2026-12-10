import { describe, expect, it } from 'vitest';
import { MIA_HUSH_S, MIA_HUSH_TAU, masterLevel, miaHushed, pickMiaHush } from './miaHush';

describe('the MIA hush (#637)', () => {
	it('is standard, with ?miahush=off as its kill switch', () => {
		expect(pickMiaHush('')).toBe(true);
		expect(pickMiaHush('?miahush=on')).toBe(true);
		expect(pickMiaHush('?miahush=off')).toBe(false);
		expect(pickMiaHush('?miahush=0')).toBe(false);
		expect(pickMiaHush('?miahush= False ')).toBe(false);
	});

	it('hushes from the moment the MIA screen appears, and never while alive', () => {
		expect(miaHushed(true, null)).toBe(false);
		expect(miaHushed(true, 0)).toBe(true);
		expect(miaHushed(true, 5000)).toBe(true);
		expect(miaHushed(false, 0)).toBe(false);
	});

	it('takes the master to nothing when muted or hushed', () => {
		expect(masterLevel(false, false)).toBe(1);
		expect(masterLevel(true, false)).toBe(0);
		expect(masterLevel(false, true)).toBe(0);
		expect(masterLevel(true, true)).toBe(0);
	});

	it('fades in about 150 ms: 95% of the way there, so it never clicks', () => {
		expect(MIA_HUSH_S).toBeCloseTo(0.15);
		expect(1 - Math.exp(-MIA_HUSH_S / MIA_HUSH_TAU)).toBeGreaterThan(0.94);
	});
});
