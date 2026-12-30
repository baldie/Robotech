import { afterEach, describe, expect, it, vi } from 'vitest';
import { prefersReducedMotion } from '../motes';
import { matchesMedia } from './media';
import { isLowPower, isPhone } from './phone';

afterEach(() => vi.unstubAllGlobals());

describe('asking the page about its device (#3414)', () => {
	it('asks once, however often it is read, and follows the answer as it changes', () => {
		const list = { matches: false };
		const matchMedia = vi.fn(() => list);
		vi.stubGlobal('matchMedia', matchMedia);
		for (let k = 0; k < 60; k++) expect(prefersReducedMotion()).toBe(false);
		expect(matchMedia).toHaveBeenCalledTimes(1);
		list.matches = true;
		expect(prefersReducedMotion()).toBe(true);
		expect([isPhone(), isLowPower()]).toEqual([true, true]);
		expect(matchMedia).toHaveBeenCalledTimes(3);
	});

	it('is false where it cannot ask', () => {
		vi.stubGlobal('matchMedia', undefined);
		expect(matchesMedia('(pointer: coarse)')).toBe(false);
		vi.stubGlobal('matchMedia', () => {
			throw new Error('no');
		});
		expect(matchesMedia('(pointer: coarse)')).toBe(false);
	});
});
