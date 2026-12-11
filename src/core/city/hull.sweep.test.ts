import { describe, expect, it } from 'vitest';
import { cityLayout } from './layout';
import { hullFaults, straightFaults } from './hull.checks';

// Every hull city's edges (#672) across many seeds, a test a seed; `hull.test.ts` checks a sample.
const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);
/** Each seed's bulges' walls, kept by the test above for the one below. */
const bulges = new Map<number, string[]>();

describe('the hull at the city’s edges, every seed (#672)', () => {
	it.each(SEEDS)('keeps seed %i sound, with the avenue and without', (seed) => {
		const on = cityLayout(seed);
		bulges.set(
			seed,
			on.hull!.bulges.map((b) => b.wall)
		);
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
			const kept = bulges.get(seed) ?? cityLayout(seed).hull!.bulges.map((b) => b.wall);
			for (const wall of ['south', 'north'] as const) {
				walls++;
				if (kept.filter((w) => w === wall).length >= 2) full++;
			}
		}
		expect(full / walls).toBeGreaterThan(0.85);
	});
});
