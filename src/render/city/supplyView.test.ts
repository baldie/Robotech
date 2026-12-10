import { describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Scene } from '@babylonjs/core/scene';
import { placeSupplies } from '../../core/city/supplies';
import { CITY_LOOK } from './looks';
import { SUPPLIES, SUPPLY_KINDS } from '../../core/meters/supplies';
import { ITEM_TRIANGLES, type ItemRef } from '../../core/city/kits';
import { createSupplyView, SUPPLY_KITS } from './supplyView';
import { cityLayout } from '../../core/city/city.fixtures';

describe('the supplies, drawn (#443)', () => {
	const eye = new Vector3(0, 10, 0);

	it('draws nothing until a run lays them out, then one call a kind and under 3k triangles', () => {
		const view = createSupplyView(new Scene(new NullEngine()), CITY_LOOK, false);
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
		const view = createSupplyView(new Scene(new NullEngine()), CITY_LOOK, false);
		const list = placeSupplies(cityLayout(1234), () => false, 1);
		view.frame(list, eye);
		const all = view.stats().triangles;
		view.frame(list.slice(1), eye);
		expect(view.stats().triangles).toBeLessThan(all);
		view.frame(null, eye);
		expect(view.stats().drawCalls).toBe(0);
	});

	it("draws fuel and both missile crates from David's models (#539), the shield from code", () => {
		expect(Object.keys(SUPPLY_KITS).sort()).toEqual(['dumbfire', 'fuel', 'missiles']);
		// Every model in the city at once, each in reach: what a run's worst frame could hold.
		let all = 0;
		for (const kind of SUPPLY_KINDS) {
			const kit = SUPPLY_KITS[kind];
			const each = kit ? ITEM_TRIANGLES[`${kit}/${kit}` as ItemRef]! : 48;
			expect(each, kind).toBeGreaterThan(0);
			all += each * SUPPLIES.count[kind];
		}
		expect(all).toBeLessThan(6500);
	});
});
