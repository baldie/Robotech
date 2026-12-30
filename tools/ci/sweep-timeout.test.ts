import { describe, expect, it } from 'vitest';

import { defaultTimeoutFor, FAST_TIMEOUT_MS, SWEEP_TIMEOUT_MS } from './sweep-timeout.ts';

describe('sweep time limit (#3971)', () => {
	it('gives sweep files 120 s and everything else 30 s', () => {
		expect(defaultTimeoutFor('/r/src/core/a.sweep.test.ts')).toBe(120_000);
		expect(defaultTimeoutFor('C:\\r\\src\\a.sweep.test.ts')).toBe(120_000);
		expect(defaultTimeoutFor('/r/src/core/a.test.ts')).toBe(30_000);
		expect(defaultTimeoutFor('/r/src/core/a.bake.test.ts')).toBe(30_000);
		expect(defaultTimeoutFor(undefined)).toBe(FAST_TIMEOUT_MS);
		expect(SWEEP_TIMEOUT_MS).toBeGreaterThan(FAST_TIMEOUT_MS);
	});

	it('leaves this fast test file on the 30 s limit', ({ task }) => {
		expect(task.timeout).toBe(FAST_TIMEOUT_MS);
	});
});
