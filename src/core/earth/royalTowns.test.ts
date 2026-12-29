// The Royal Command Battloid gets about a whole town (#3432): one. ./royalTowns.sweep has more.
import { expect, it } from 'vitest';
import { roved } from './royal.checks';

it('flies, lands and takes off all over the town, never stuck and through nothing (town 5)', () => {
	const { wrong, stuck, hung, landed, left, gone } = roved(5, 4);
	expect(wrong).toEqual([]);
	expect(gone).toBeGreaterThan(500);
	expect(landed).toBeGreaterThan(3);
	expect(left).toBeGreaterThan(3);
	expect(stuck).toBeLessThan(1500);
	expect(hung).toBeLessThan(3500);
});

it('the green one, higher and quicker, does too (town 5)', () => {
	const { wrong, stuck, hung, landed, gone } = roved(5, 4, 'green');
	expect(wrong).toEqual([]);
	expect(gone).toBeGreaterThan(500);
	expect(landed).toBeGreaterThan(2);
	expect(stuck).toBeLessThan(1500);
	expect(hung).toBeLessThan(3500);
});
