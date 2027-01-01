// The Royal Command Battloid in a run of towns (#3432): never stuck, through nothing.
import { expect, it } from 'vitest';
import { roved } from './royal.checks';

it.each([1, 2, 3, 7, 9, 12, 21, 29, 42, 77])(
	'flies, lands and takes off all over the town, never stuck and through nothing (town %i)',
	(seed) => {
		for (const hue of ['pink', 'green', 'black'] as const) {
			const { wrong, stuck, hung, landed, left, gone } = roved(seed, 8, hue);
			expect(wrong).toEqual([]);
			expect(gone).toBeGreaterThan(1000);
			expect(landed).toBeGreaterThan(hue === 'pink' ? 6 : 4);
			expect(left).toBeGreaterThan(hue === 'pink' ? 6 : 4);
			expect(stuck).toBeLessThan(1500);
			expect(hung).toBeLessThan(3500);
		}
	},
	120_000
);
