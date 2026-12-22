import { describe } from 'vitest';
import { groundOpeningChecks } from './groundOpenings.checks';

/** The exhaustive case behind groundOpenings.test.ts's sample (#472): every bunker's well and tunnel mouth of forty cities (#1306). */
describe('where the street opens to below it, every opening (#1306)', () => {
	groundOpeningChecks(
		Array.from({ length: 40 }, (_, i) => i + 1),
		{ allFronts: true }
	);
});
