// Parity (#1416), every case: every hour of a PDT and a PST day.
import { describe, expect, it } from 'vitest';
import {
	CATCH_UP_ANSWERS,
	FULL_GRID,
	MORNING_ANSWERS,
	checkCatchUpParity,
	checkMorningParity
} from './catch-up.parity.checks.ts';

describe('the merged decision matches both old scripts (every case)', () => {
	it('a morning cron or dispatch answers as morning.ts did, whatever the batching', () => {
		expect(checkMorningParity(FULL_GRID)).toEqual(MORNING_ANSWERS);
	});
	it('a push or CI completion answers as catch-up.ts did, wait included', () => {
		expect(checkCatchUpParity(FULL_GRID)).toEqual(CATCH_UP_ANSWERS);
	});
});
