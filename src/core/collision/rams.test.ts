import { describe, expect, it } from 'vitest';
import { fly, KNOWN, rams } from './rams.checks';

describe('ramming the SDF-1 and pushing on (#2930)', () => {
	it.each(KNOWN.map((ram, i) => [i, ram] as const))(
		'never carries the fighter through the hull where it once did (%i)',
		(_, ram) => {
			expect(fly(ram, 300)).toBeNull();
		}
	);

	it.each(['fighter', 'guardian', 'battloid'] as const)(
		'leaves the %s outside, wherever it rams it',
		(form) => {
			for (const ram of rams(1, 20, form)) expect(fly(ram, 240)).toBeNull();
		}
	);
});
