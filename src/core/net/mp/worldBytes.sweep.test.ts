import { describe, it } from 'vitest';
import { expectInBudget } from './worldBytes.checks';
import { measureWorldBytes } from './worldBytes';

describe('a client of a stepped world stays inside its bytes for ten seconds (#2433)', () => {
	it.each([2, 8] as const)('with %i players', { timeout: 120_000 }, (n) => {
		expectInBudget(n, measureWorldBytes(n, 10));
	});
});
