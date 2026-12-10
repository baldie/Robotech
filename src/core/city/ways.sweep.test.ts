import { describe, expect, it } from 'vitest';
import { cityLayout } from './layout';
import { avenueFaults, gridFaults } from './ways.checks';

// Every avenue city's street shapes (#664) across many seeds; `layout.test.ts` checks a sample.
describe('the diagonal avenue and the superblocks, every seed (#664)', () => {
	it('keeps the avenue, the square and the superblocks sound, and the grid city intact', () => {
		const faults: string[] = [];
		for (let seed = 1; seed <= 100; seed++) {
			const on = cityLayout(seed);
			faults.push(...avenueFaults(seed, on), ...gridFaults(seed, on));
		}
		expect(faults).toEqual([]);
	});
});
