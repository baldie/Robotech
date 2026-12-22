// The exhaustive case behind signs.test.ts's few seeds (#472, #783): in city
// after city, the record store's two signs hang on its own face.
import { describe, expect, it } from 'vitest';
import { macrossCity } from '../city/levels';
import { storeSigns } from './signs';
import { offFace } from './signs.checks';
import { cassetteSites } from './sites';

describe("the record store's signs in every city (#783)", () => {
	it('hangs both on the store’s own face', () => {
		const bad: string[] = [];
		for (let seed = 100; seed < 130; seed++) {
			const layout = macrossCity(seed);
			const s = cassetteSites(layout);
			if (!s) throw new Error(`seed ${seed}: no cassette sites`);
			const signs = storeSigns(layout, s.stores[0]!);
			if (signs.length !== 2) bad.push(`seed ${seed}: ${signs.length} signs`);
			for (const g of signs) {
				const why = offFace(layout, s.stores[0]!, g);
				if (why) bad.push(`seed ${seed} ${g.label}: ${why}`);
			}
		}
		expect(bad).toEqual([]);
	}, 600_000);
});
