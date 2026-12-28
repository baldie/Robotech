// The Royal Command Battloid in a run of towns (#3432): never stuck, through nothing.
import { expect, it } from 'vitest';
import { roved } from './royal.checks';

it.each([1, 2, 3, 7, 9, 12, 21, 29, 42, 77])(
	'flies, lands and takes off all over the town, never stuck and through nothing (town %i)',
	(seed) => {
		const { wrong, stuck, landed, left, gone } = roved(seed, 8);
		expect(wrong).toEqual([]);
		expect(gone).toBeGreaterThan(1000);
		expect(landed).toBeGreaterThan(6);
		expect(left).toBeGreaterThan(6);
		expect(stuck).toBeLessThan(1500);
	},
	120_000
);
