import { describe, expect, it } from 'vitest';
import { BOOM_AFTER_S, bigOne, pickBoomSilence } from './boomSilence';

describe('silence before the boom (#2741)', () => {
	it('is off unless asked for', () => {
		expect(pickBoomSilence('')).toBe(false);
		expect(pickBoomSilence('?boomsilence=on')).toBe(true);
		expect(pickBoomSilence('?boomsilence=off')).toBe(false);
	});

	it('lasts about a third of a second: longer reads as the sound breaking', () => {
		expect(BOOM_AFTER_S).toBeGreaterThan(0.25);
		expect(BOOM_AFTER_S).toBeLessThan(0.5);
	});

	const strike = (landed: number) => ({ beacon: { strike: { landed } } });

	it("takes the player's Heavy Rocket, not the small missiles", () => {
		expect(bigOne({ run: {}, missiles: { bursts: [{}, { dumb: true }] } })).toBe(true);
		expect(bigOne({ run: {}, missiles: { bursts: [{}, {}] } })).toBe(false);
		expect(bigOne({ run: {} })).toBe(false);
	});

	it("takes the first of a barrage's rounds, not the rest", () => {
		expect(bigOne({ run: strike(1), beacon: { landed: [{}] } })).toBe(true);
		// A skipped cut brings every round down at once: still the first.
		expect(bigOne({ run: strike(13), beacon: { landed: Array(13).fill({}) } })).toBe(true);
		expect(bigOne({ run: strike(2), beacon: { landed: [{}] } })).toBe(false);
		expect(bigOne({ run: strike(1), beacon: {} })).toBe(false);
	});
});
