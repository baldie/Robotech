import { describe, expect, it } from 'vitest';
import { expectInBudget } from './worldBytes.checks';
import { measureWorldBytes } from './worldBytes';

/**
 * Bytes a second per client in a stepped city (#2433; multiplayer spec section
 * 11 rule 6, "bytes and counts are tests"): its first two seconds, the
 * dearest. `worldBytes.sweep.test.ts` plays ten.
 */
describe('a client of a stepped world stays inside its bytes (#2433)', () => {
	it.each([2, 8] as const)('with %i players, down, up and on joining', { timeout: 30_000 }, (n) => {
		expectInBudget(n, measureWorldBytes(n, 2));
	});

	it('is sent whole snapshots only until its first word is back', { timeout: 30_000 }, () => {
		const { keyframes } = measureWorldBytes(2, 2);
		expect(keyframes).toBeGreaterThanOrEqual(0);
		expect(keyframes).toBeLessThanOrEqual(2 * 5);
	});
});
