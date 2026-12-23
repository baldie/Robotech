import { describe, expect, it } from 'vitest';
import { depotStores } from './depotStores';
import { checkStores, storeCity } from './depotStores.checks';
import { macrossCity } from './levels';
import { cityLayout } from './simCity';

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

describe('the UN Spacy stores on the depots aprons (#1213)', () => {
	it('are the same for the same seed, on their own stream', () => {
		const a = depotStores(storeCity(4)).map((p) => p.placement);
		const b = depotStores(storeCity(4)).map((p) => p.placement);
		expect(a).toEqual(b);
		expect(depotStores(storeCity(5)).map((p) => p.placement)).not.toEqual(a);
	});

	it('are none without bunkers: the sheds, or no depots at all', () => {
		expect(depotStores(cityLayout('?depot=shed', 3))).toEqual([]);
		expect(depotStores(cityLayout('?repair=off', 3))).toEqual([]);
		expect(depotStores(macrossCity(3))).toEqual([]);
	});
});
