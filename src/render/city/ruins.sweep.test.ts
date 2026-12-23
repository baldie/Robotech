// The other cities behind ruins.test.ts (#454, #2713).
import { describe } from 'vitest';
import { ruinChecks } from './ruins.checks';

describe('ruins in the city geometry (#454)', () => {
	ruinChecks([
		[11, true],
		[5, false]
	]);
});
