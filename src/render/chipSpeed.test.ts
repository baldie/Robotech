// The fixed sum that says how fast the device's chip runs just now (#4561).
import { describe, expect, it } from 'vitest';
import { chipSum, timeChip } from './chipSpeed';

describe("the chip's own speed (#4561)", () => {
	it('is the same work every time, and its answer is used, so no compiler may skip it', () => {
		const first = chipSum();
		expect(first).not.toBe(0);
		for (let i = 0; i < 5; i++) expect(chipSum()).toBe(first);
	});

	it('times one run by the clock it is given', () => {
		const clock = [100, 100.3];
		expect(timeChip(() => clock.shift()!)).toBeCloseTo(0.3);
		expect(clock).toEqual([]);
	});
});
