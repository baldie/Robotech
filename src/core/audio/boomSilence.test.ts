import { describe, expect, it } from 'vitest';
import type { RunStep } from '../run';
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

	it("takes the player's Heavy Rocket, not the small missiles", () => {
		expect(bigOne({ missiles: { bursts: [{}, { dumb: true }] } })).toBe(true);
		expect(bigOne({ missiles: { bursts: [{}, {}] } })).toBe(false);
		expect(bigOne({})).toBe(false);
	});

	it("takes the first of a barrage's rounds, not the rest", () => {
		const landed = [{ x: 0, y: 0, z: 0 }];
		const first: Pick<RunStep, 'beacon'> = { beacon: { landed, first: true } };
		const later: Pick<RunStep, 'beacon'> = { beacon: { landed } };
		expect(bigOne(first)).toBe(true);
		expect(bigOne(later)).toBe(false);
	});
});
