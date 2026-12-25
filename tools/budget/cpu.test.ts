import { describe, expect, it } from 'vitest';
import { CPU_SLOWDOWN, MOST, REFERENCE_MS, slowdownFor } from './cpu.ts';

describe('the slow phone is the same phone on every machine (#3101)', () => {
	it('is the plain slowdown on a machine of the reference speed', () => {
		expect(slowdownFor(REFERENCE_MS)).toBe(CPU_SLOWDOWN);
	});

	it('leaves the fixed work taking the same time on a fast and a slow machine', () => {
		for (const ms of [REFERENCE_MS * 0.7, REFERENCE_MS, REFERENCE_MS * 1.4])
			expect(ms * slowdownFor(ms)).toBeCloseTo(REFERENCE_MS * CPU_SLOWDOWN);
	});

	it('stops correcting for a machine too far from the reference to believe', () => {
		expect(slowdownFor(REFERENCE_MS / 100)).toBe(CPU_SLOWDOWN * MOST);
		expect(slowdownFor(REFERENCE_MS * 100)).toBe(CPU_SLOWDOWN / MOST);
	});

	it('refuses a reading that is no time at all', () => {
		expect(() => slowdownFor(0)).toThrow();
		expect(() => slowdownFor(NaN)).toThrow();
	});
});
