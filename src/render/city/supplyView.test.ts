import { describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import { placeSupplies } from '../../core/city/supplies';
import { cityLayout } from '../../core/city/layout';
import { CITY_LOOK } from './looks';
import { SUPPLIES, SUPPLY_KINDS } from '../../core/meters/supplies';
import { ITEM_TRIANGLES, type ItemRef } from '../../core/city/kits';
import { createSupplyView, SUPPLY_KITS } from './supplyView';
import { FOE_LOOK, LOOT_LOOK, radarLook, supplyLoot } from '../../core/onfoot/loot';

describe('the supplies, drawn (#443)', () => {
	const eye = new Vector3(0, 10, 0);

	it('draws nothing until a run lays them out, then one call a kind and under 3k triangles', () => {
		const view = createSupplyView(new Scene(new NullEngine()), CITY_LOOK, false);
		view.frame(null, eye);
		expect(view.stats()).toEqual({ drawCalls: 0, triangles: 0 });
		const list = placeSupplies(cityLayout(1234), () => false, 1);
		view.frame(list, eye);
		const { drawCalls, triangles } = view.stats();
		expect(drawCalls).toBe(SUPPLY_KINDS.length);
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

	it('lays them out once, however often a copy of the same list comes (#2431)', () => {
		const scene = new Scene(new NullEngine());
		const view = createSupplyView(scene, CITY_LOOK, false);
		const list = placeSupplies(cityLayout(1234), () => false, 1);
		view.frame(list, eye);
		let laid = 0;
		for (const m of scene.meshes as Mesh[]) {
			const set = m.thinInstanceBufferUpdated.bind(m);
			m.thinInstanceBufferUpdated = (...args) => (laid++, set(...args));
		}
		view.frame(structuredClone(list), eye);
		expect(laid).toBe(0);
		view.frame(structuredClone(list.slice(1)), eye);
		expect(laid).toBeGreaterThan(0);
	});

	it("draws both missile crates from David's models (#539)", () => {
		expect(Object.keys(SUPPLY_KITS).sort()).toEqual(['dumbfire', 'missiles']);
		// Every model in the city at once, each in reach: what a run's worst frame could hold.
		let all = 0;
		for (const kind of SUPPLY_KINDS) {
			const kit = SUPPLY_KITS[kind];
			const each = kit ? ITEM_TRIANGLES[`${kit}/${kit}` as ItemRef]! : 48;
			expect(each, kind).toBeGreaterThan(0);
			all += each * SUPPLIES.count[kind];
		}
		expect(all).toBeLessThan(7500); // 6500 until #1517 tripled the dumbfire crates
	});
});

describe('each supply kind, from spawn to radar (#1138)', () => {
	const list = placeSupplies(cityLayout(1234), () => false, 1);

	it('spawns each kind as itself, as many as the run asks for', () => {
		for (const kind of SUPPLY_KINDS)
			expect(list.filter((s) => s.kind === kind).length, kind).toBe(SUPPLIES.count[kind]);
	});

	for (const kind of SUPPLY_KINDS)
		it(`draws a ${kind} crate with its own kit and marks it in its own look`, () => {
			const kit = SUPPLY_KITS[kind];
			// David's model named for the kind, or the code model (the shield): never another kind's.
			if (kit !== undefined) expect(kit).toBe(kind);
			for (const s of list.filter((s) => s.kind === kind)) {
				const p = supplyLoot(s);
				expect(p).toMatchObject({ id: `supply.${s.id}`, x: s.x, y: s.y, z: s.z });
				const look = radarLook(p.kind);
				// Both missile crates are ordnance, the yellow diamond; every other kind is itself.
				const want = kind === 'missiles' || kind === 'dumbfire' ? 'ordnance' : kind;
				expect(p.kind).toBe(want);
				expect(look).toBe(LOOT_LOOK[want as keyof typeof LOOT_LOOK]);
				expect(look.colour).not.toBe(FOE_LOOK.colour);
				expect(look.shape).not.toBe(FOE_LOOK.shape);
			}
		});

	it('marks a dumbfire crate as ordnance, never as anything else', () => {
		const dumbfire = list.filter((s) => s.kind === 'dumbfire');
		expect(dumbfire.length).toBeGreaterThan(0);
		for (const s of dumbfire)
			expect(radarLook(supplyLoot(s).kind)).toEqual({ colour: '#fff76b', shape: 'diamond' });
	});
});
