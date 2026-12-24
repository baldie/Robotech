import { expect, it } from 'vitest';
import { fly, rams } from './rams.checks';

/** The fighter went through in about 1 of 300 of these before #2930 (rams.test.ts has the sample). */
it.each([
	['fighter', 900],
	['guardian', 200],
	['battloid', 200]
] as const)(
	'no %s is ever behind a plate of the SDF-1’s hull (#2930): %i sustained rams',
	{ timeout: 240_000 },
	(form, count) => {
		for (const ram of rams(11, count, form)) expect(fly(ram, 300)).toBeNull();
	}
);
