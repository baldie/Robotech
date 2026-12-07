import { afterEach, describe, expect, it, vi } from 'vitest';
import { isPhone, PHONE_QUERY } from './phone';

afterEach(() => vi.unstubAllGlobals());

describe('isPhone', () => {
	it('asks for a touch screen that cannot hover, the test flight input uses', () => {
		expect(PHONE_QUERY).toBe('(hover: none) and (pointer: coarse)');
		const asked: string[] = [];
		vi.stubGlobal('matchMedia', (query: string) => {
			asked.push(query);
			return { matches: true };
		});
		expect(isPhone()).toBe(true);
		expect(asked).toEqual([PHONE_QUERY]);
	});

	it('is false without matchMedia, or when it throws', () => {
		vi.stubGlobal('matchMedia', undefined);
		expect(isPhone()).toBe(false);
		vi.stubGlobal('matchMedia', () => {
			throw new Error('no media queries here');
		});
		expect(isPhone()).toBe(false);
	});
});
