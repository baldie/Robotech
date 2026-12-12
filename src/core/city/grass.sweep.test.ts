import { describe, expect, it } from 'vitest';
import { grassFaults } from './grass.checks';

// Every seed's grass (#1038), a test a seed; `grass.test.ts` checks a sample.
const SEEDS = Array.from({ length: 60 }, (_, i) => i + 1);

describe('where the grass is, every seed (#1038)', () => {
	it.each(SEEDS)('sounds right on and off the grass in seed %i', (seed) => {
		expect(grassFaults(seed)).toEqual([]);
	});
});
