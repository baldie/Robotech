// The slower cases of windowDolls.test.ts, moved out of the edit loop (#2713).
import { describe, expect, it } from 'vitest';
import { macrossCity } from './levels';
import { windowDolls, windowDollsKnown, warmWindowDolls } from './windowDolls';
import { SEEDS, ticking } from './windowDolls.checks';

describe('placing the window dolls ahead of need, a slice a frame (#1619)', () => {
	it('the same dolls placed at once, warmed a slice at a time, or finished part way', () => {
		const seed = SEEDS[1]!;
		const whole = windowDolls(macrossCity(seed), { offices: true });
		expect(whole.length).toBeGreaterThan(0);
		const fresh = macrossCity(seed);
		expect(windowDollsKnown(fresh, { offices: true })).toBeNull();
		const now = ticking();
		let frames = 1;
		while (!warmWindowDolls(fresh, { offices: true }, 5, now)) {
			expect(windowDollsKnown(fresh, { offices: true })).toBeNull();
			frames++;
		}
		// Spread over many frames, not one.
		expect(frames).toBeGreaterThan(10);
		expect(windowDollsKnown(fresh, { offices: true })).toEqual(whole);
		expect(windowDolls(fresh, { offices: true })).toBe(windowDollsKnown(fresh, { offices: true }));
		expect(warmWindowDolls(fresh, { offices: true }, 5, now)).toBe(true);
		// Asked for part way through: finished there and then, the same.
		const part = macrossCity(seed);
		warmWindowDolls(part, { offices: true }, 5, now);
		warmWindowDolls(part, { offices: true }, 5, now);
		expect(windowDollsKnown(part, { offices: true })).toBeNull();
		expect(windowDolls(part, { offices: true })).toEqual(whole);
		// Plain and office insides are placed apart.
		expect(windowDollsKnown(part)).toBeNull();
	});
});
