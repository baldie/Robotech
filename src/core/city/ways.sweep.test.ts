import { describe, expect, it } from 'vitest';
import { cityLayout } from './layout';
import { avenueFaults, gridFaults } from './ways.checks';

// Every avenue city's street shapes (#664) across many seeds, a test a seed; `layout.test.ts`
// checks a sample.
const SEEDS = Array.from({ length: 60 }, (_, i) => i + 1);

describe('the diagonal avenue and the superblocks, every seed (#664)', () => {
	it.each(SEEDS)('keeps seed %i sound, and its grid city intact', (seed) => {
		const on = cityLayout(seed);
		expect([...avenueFaults(seed, on), ...gridFaults(seed, on)]).toEqual([]);
	});
});
