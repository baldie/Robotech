import { describe, expect, it } from 'vitest';
import { shotSet, SHOTS } from '../visual/shots.ts';
import { defaultProfiles, parseProfile, phoneChecksOn } from './devices.ts';

// The phone checks ship switched off (David, 2026-12-14, #1430).
describe('the phone checks switch', () => {
	it('is off unless PHONE_CHECKS=1', () => {
		expect(phoneChecksOn({})).toBe(false);
		expect(phoneChecksOn({ PHONE_CHECKS: '0' })).toBe(false);
		expect(phoneChecksOn({ PHONE_CHECKS: '1' })).toBe(true);
	});

	it('boots the desktop alone by default, both with the switch', () => {
		expect(defaultProfiles({})).toEqual(['desktop']);
		expect(defaultProfiles({ PHONE_CHECKS: '1' })).toEqual(['desktop', 'phone']);
	});

	it('reads --profile desktop, phone or all', () => {
		expect(parseProfile('desktop')).toEqual(['desktop']);
		expect(parseProfile('phone')).toEqual(['phone']);
		expect(parseProfile('all')).toEqual(['desktop', 'phone']);
		expect(() => parseProfile('tablet')).toThrow();
	});

	it('leaves the phone shots out of a default visual run', () => {
		expect(shotSet(false).some((s) => s.device === 'phone')).toBe(false);
		expect(shotSet(false).length).toBe(SHOTS.filter((s) => s.device !== 'phone').length);
		expect(shotSet(true)).toEqual(SHOTS);
	});
});
