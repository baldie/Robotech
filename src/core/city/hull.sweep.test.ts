import { describe, expect, it } from 'vitest';
import { cityLayout } from './layout';
import { hullFaults, straightFaults } from './hull.checks';

// Every hull city's edges (#672) across many seeds, a test a seed; `hull.test.ts` checks a sample.
const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);

describe('the hull at the city’s edges, every seed (#672)', () => {
	it.each(SEEDS)('keeps seed %i sound, with the avenue and without', (seed) => {
		const on = cityLayout(seed);
		expect([
			...hullFaults(seed, on),
			...hullFaults(seed, cityLayout(seed, { avenue: false })),
			...straightFaults(seed, on)
		]).toEqual([]);
	});

	it('gives most long walls two or three bulges', () => {
		let walls = 0,
			full = 0;
		for (const seed of SEEDS) {
			const h = cityLayout(seed).hull!;
			for (const wall of ['south', 'north'] as const) {
				walls++;
				if (h.bulges.filter((b) => b.wall === wall).length >= 2) full++;
			}
		}
		expect(full / walls).toBeGreaterThan(0.85);
	});
});
