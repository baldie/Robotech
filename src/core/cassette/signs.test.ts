import { describe, expect, it } from 'vitest';
import { macrossCity } from '../city/levels';
import { storeSigns, type StoreSign } from './signs';
import { offFace } from './signs.checks';
import { cassetteSites } from './sites';

describe("the record store's signs (#783)", () => {
	for (const seed of [1, 7, 23]) {
		it(`hangs both on the store's own face, the plaque beside the door (seed ${seed})`, () => {
			const layout = macrossCity(seed);
			for (const store of cassetteSites(layout)!.stores) {
				const signs = storeSigns(layout, store);
				expect(signs.map((s) => s.label)).toEqual(['RECORDS & DISCS', 'DISCS']);
				for (const s of signs) expect(offFace(layout, store, s), `${s.label}`).toBeNull();
			}
		});
	}

	it('rejects the old pavement board: 1.6 m out on the sidewalk, attached to nothing', () => {
		const layout = macrossCity(7);
		const store = cassetteSites(layout)!.stores[0]!;
		const plaque = storeSigns(layout, store).find((s) => s.label === 'DISCS')!;
		const old: StoreSign = {
			...plaque,
			x: plaque.x + store.out.x * 1.54,
			z: plaque.z + store.out.z * 1.54,
			y: store.door.y0 + 0.65
		};
		expect(offFace(layout, store, old)).toMatch(/off the face/);
	});
});
