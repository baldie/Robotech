import { describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Scene } from '@babylonjs/core/scene';
import { placeSupplies } from '../../core/city/supplies';
import { CITY_LOOK } from './looks';
import { createSupplyView, pickDumbfireCrate } from './supplyView';
import { cityLayout } from '../../core/city/city.fixtures';

describe('the supplies, drawn (#443)', () => {
	const eye = new Vector3(0, 10, 0);

	it('draws nothing until a run lays them out, then one call a kind and under 3k triangles', () => {
		const view = createSupplyView(new Scene(new NullEngine()), CITY_LOOK);
		view.frame(null, eye);
		expect(view.stats()).toEqual({ drawCalls: 0, triangles: 0 });
		const list = placeSupplies(cityLayout(1234), () => false, 1);
		view.frame(list, eye);
		const { drawCalls, triangles } = view.stats();
		expect(drawCalls).toBe(4);
		expect(triangles).toBeGreaterThan(0);
		expect(triangles).toBeLessThan(3000);
	});

	it('stops drawing one once it is picked up, and all of them once the run has none', () => {
		const view = createSupplyView(new Scene(new NullEngine()), CITY_LOOK);
		const list = placeSupplies(cityLayout(1234), () => false, 1);
		view.frame(list, eye);
		const all = view.stats().triangles;
		view.frame(list.slice(1), eye);
		expect(view.stats().triangles).toBeLessThan(all);
		view.frame(null, eye);
		expect(view.stats().drawCalls).toBe(0);
	});

	it('draws the dumbfire crate as one round, or as a red-banded crate for the #445 card', () => {
		expect(pickDumbfireCrate('')).toBe('tube');
		expect(pickDumbfireCrate('?dumbcrate=crate')).toBe('crate');
		const list = placeSupplies(cityLayout(1234), () => false, 1).filter(
			(s) => s.kind === 'dumbfire'
		);
		expect(list.length).toBeGreaterThan(0);
		const tube = createSupplyView(new Scene(new NullEngine()), CITY_LOOK, 'tube');
		const crate = createSupplyView(new Scene(new NullEngine()), CITY_LOOK, 'crate');
		tube.frame(list, eye);
		crate.frame(list, eye);
		expect(tube.stats().drawCalls).toBe(1);
		expect(crate.stats().triangles).toBeLessThan(tube.stats().triangles);
	});
});
