import { describe, expect, it } from 'vitest';
import { cityLayout } from './simCity';
import { checkStores, storeCity } from './depotStores.checks';
import { depotStores, storeBoxes } from './depotStores';
import { pickDepotStores } from './pick';
import { cityWorld } from '../world/city';
import { LAYER } from '../world/layers';
import { withDepots } from '../depot/depots';
import { macrossCity } from './levels';

// A seeded sample of cities (#1213); depotStores.sweep.test runs every seed.
describe('the UN Spacy stores on the depots aprons (#1213)', () => {
	it('stand along the apron, off the blockhouse, the blast door and the landing room, under the cap', () => {
		for (const seed of [1, 7, 23]) {
			const { aprons, pieces } = checkStores(seed);
			expect(aprons, `city ${seed}`).toBeGreaterThan(0);
			expect(pieces, `city ${seed}`).toBeGreaterThan(aprons * 6 - 1);
		}
	});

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

	it('put the big ones in the world as street dressing, tagged with their store', () => {
		const layout = withDepots(macrossCity(2));
		const stores = depotStores(layout);
		const world = cityWorld(layout, { stores });
		const solid = stores.filter((s) => s.solid);
		expect(solid.length).toBeGreaterThan(0);
		const tagged = world.boxes.filter(
			(e) => e.placement && e.placement.item.startsWith('depotstores/')
		);
		expect(tagged.length).toBe(solid.reduce((n, s) => n + storeBoxes(s).length, 0));
		for (const e of tagged) expect(e.layers).toBe(LAYER.DRESSING);
		// Off, the world is as before.
		expect(cityWorld(layout).boxes.length).toBe(world.boxes.length - tagged.length);
	});

	it('ship standard, `?depotstores=off` the bare aprons', () => {
		expect(pickDepotStores('')).toBe(true);
		expect(pickDepotStores('?depotstores=on')).toBe(true);
		for (const off of ['off', '0', 'false'])
			expect(pickDepotStores(`?depotstores=${off}`)).toBe(false);
	});
});
