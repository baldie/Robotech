import { describe, expect, it } from 'vitest';
import { checkStores } from './depotStores.checks';

// Every seed's depots (#1213): the exhaustive case behind depotStores.test.
describe('the UN Spacy stores on every depot apron, 100 seeds (#1213)', () => {
	it('keep every rule', () => {
		let aprons = 0,
			masts = 0;
		for (let seed = 1; seed <= 100; seed++) {
			const r = checkStores(seed);
			aprons += r.aprons;
			masts += r.masts;
		}
		expect(aprons).toBeGreaterThan(300);
		// The radio mast on all but the narrowest lots.
		expect(masts / aprons).toBeGreaterThan(0.9);
	}, 600_000);
});
