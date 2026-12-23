// The rubble costs the city no triangle (#454): its heaviest city here, two more in
// ruins.sweep.test.ts, what is asked of each in ruins.checks.ts.
import { describe } from 'vitest';
import { ruinChecks } from './ruins.checks';

describe('ruins in the city geometry (#454)', () => {
	ruinChecks([[29, false]]);
});
