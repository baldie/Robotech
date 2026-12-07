import { afterEach, describe, expect, it, vi } from 'vitest';
import { isLowPower, isPhone, LOW_POWER_QUERY, PHONE_QUERY } from './phone';

afterEach(() => vi.unstubAllGlobals());

/** Stubs matchMedia to match only `matching`, and records what was asked. */
function media(...matching: string[]) {
	const asked: string[] = [];
	vi.stubGlobal('matchMedia', (query: string) => {
		asked.push(query);
		return { matches: matching.includes(query) };
	});
	return asked;
}

describe('isPhone', () => {
	it('asks for a touch screen that cannot hover', () => {
		expect(PHONE_QUERY).toBe('(hover: none) and (pointer: coarse)');
		const asked = media(PHONE_QUERY);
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

describe('isLowPower', () => {
	it('asks only for a coarse pointer, so a touch screen that can hover still gets the cheap budget', () => {
		expect(LOW_POWER_QUERY).toBe('(pointer: coarse)');
		const asked = media(LOW_POWER_QUERY);
		expect(isLowPower()).toBe(true);
		expect(isPhone()).toBe(false);
		expect(asked).toEqual([LOW_POWER_QUERY, PHONE_QUERY]);
	});

	it('is false without matchMedia, or when it throws', () => {
		vi.stubGlobal('matchMedia', undefined);
		expect(isLowPower()).toBe(false);
		vi.stubGlobal('matchMedia', () => {
			throw new Error('no media queries here');
		});
		expect(isLowPower()).toBe(false);
	});
});
