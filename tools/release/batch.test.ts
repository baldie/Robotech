import { describe, expect, it } from 'vitest';
import { BATCH_MINUTES } from './batch.mjs';

describe('BATCH_MINUTES', () => {
	it('is 8, as #1115 asks (was 15, #1014)', () => {
		expect(BATCH_MINUTES).toBe(8);
	});
});
