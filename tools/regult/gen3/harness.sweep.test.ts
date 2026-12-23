// The slower cases of harness.test.ts, moved out of the edit loop (#2713).
import { describe, expect, it } from 'vitest';
import { begin, play, type Fight } from './encounters';
import { audit } from './harness';
import { all, lab, edge } from './harness.checks';

describe('Regult Gen 3 fights (#2672)', () => {
	it('does the same twice, and cannot tell where a hidden machine went', () => {
		const run = () => play(edge, begin(edge), lab('reposition'), 8000);
		const a: Fight = run().fight;
		expect(run().fight).toEqual(a);
		let audits = 0;
		for (const e of all) {
			const got = audit(e, () => lab('advance'));
			audits += got.audits;
			expect(got.leaks).toBe(0);
		}
		expect(audits).toBeGreaterThan(0);
	});
});
