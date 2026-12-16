import { describe, expect, it } from 'vitest';
import { box } from '../collision/proxy';
import { macrossCity } from './levels';
import {
	ALLEY_ITEMS,
	ALLEYS,
	alleyPlacements,
	alleys,
	alleyTriangles,
	CAN_ITEM,
	PIPE_ITEMS,
	PIPE_PIECES,
	STAIN_ITEMS
} from './alleys';
import {
	ALLEY_FRAME,
	alleyCity,
	backs,
	capped,
	clear,
	doors,
	grounded,
	kinds,
	panes,
	windowsClear,
	worstAdded
} from './alleys.checks';
import { reachOf, standInsOf } from './budget';
import { ITEM_SIZES } from './kits';
import { cityLayout } from './simCity';

// Alleys and building backs (#1216): a seeded sample here, every seed on both
// tiers in alleys.sweep.test.ts.
describe('the alleys and building backs (#1216)', () => {
	it('a prefab (#1295) rerolls no clutter on walls away from it: each wall draws from its own stream', () => {
		const old = cityLayout('?prefabs=old', 3);
		const laid = cityLayout('', 3);
		const lots = laid.buildings.filter((b) => b.prefab).map((b) => b.lot);
		expect(lots.length).toBeGreaterThan(0);
		// Past the pipes' and a cluster's reach of every prefab lot, a wall is dressed as it was.
		const far = (a: { pieces: readonly { x: number; z: number }[] }) =>
			a.pieces.every((p) =>
				lots.every((l) => Math.max(l.x0 - p.x, p.x - l.x1, l.z0 - p.z, p.z - l.z1) > 200)
			);
		const key = (a: { building: number; face: number; pieces: readonly unknown[] }) =>
			`${a.building}:${a.face}:${JSON.stringify(a.pieces)}`;
		const before = alleys(old, [], { lowPower: false }).filter(far).map(key);
		const after = new Set(alleys(laid, [], { lowPower: false }).filter(far).map(key));
		expect(before.length).toBeGreaterThan(50);
		expect(before.filter((k) => !after.has(k))).toEqual([]);
	});

	it('dress the backs of city 3, clear of doors, glass, streets and stairs, each on its floor', () => {
		const c = alleyCity(3, false);
		expect([
			...kinds(c),
			...doors(c),
			...panes(c),
			...backs(c),
			...grounded(c),
			...clear(c),
			...capped(c),
			...windowsClear(c)
		]).toEqual([]);
		// Every kind somewhere in the city (#1280: the cans and the pipes too), and the bins against the walls.
		expect(new Set(c.pieces.map((p) => p.item)).size).toBe(
			new Set(Object.values(ALLEY_ITEMS)).size
		);
		expect(c.pieces.filter((p) => p.item === CAN_ITEM).length).toBeGreaterThan(20);
		// Downpipes stood upright, and wall runs along their walls.
		expect(c.pieces.filter((p) => p.item === PIPE_ITEMS.straight && p.roll).length).toBeGreaterThan(
			5
		);
		expect(
			c.pieces.filter((p) => p.item === PIPE_ITEMS.straight && !p.roll).length
		).toBeGreaterThan(0);
		expect(c.pieces.filter((p) => p.item === 'alleyprops/dumpster').length).toBeGreaterThan(5);
	}, 60_000);

	it('hang no meter or junction box over a painted window, wherever its group slid (#1708)', () => {
		// Seed 1 hung four over windows when a group slid back along its wall.
		expect(windowsClear(alleyCity(1, false))).toEqual([]);
	}, 60_000);

	it('add no more than the budget to any frame at street height', () => {
		const c = alleyCity(11, false);
		expect(worstAdded(c, 30).triangles).toBeLessThan(ALLEY_FRAME);
	}, 60_000);

	it('are the same for the same seed, on their own stream', () => {
		const layout = macrossCity(7);
		const a = alleyPlacements(alleys(layout, [], { lowPower: false }));
		const b = alleyPlacements(alleys(layout, [], { lowPower: false }));
		expect(a.length).toBeGreaterThan(200);
		expect(b).toEqual(a);
		// Low power: fewer.
		expect(alleyPlacements(alleys(layout, [], { lowPower: true })).length).toBeLessThan(a.length);
	}, 60_000);

	it('leave out a piece that would stand in something, never the wall around it', () => {
		const layout = macrossCity(7);
		const free = alleys(layout, [], { lowPower: false });
		const a = free.find((x) => x.pieces.length >= 2)!;
		const p = a.pieces.find((q) => STAIN_ITEMS.includes(q.item)) ?? a.pieces[0]!;
		const blocked = [box({ x: p.x, y: p.y + 0.3, z: p.z }, { x: 0.05, y: 0.3, z: 0.05 })];
		const again = alleys(layout, blocked, { lowPower: false }).find(
			(x) => x.building === a.building && x.face === a.face
		)!;
		expect(again.pieces).not.toContainEqual(p);
		expect(again.pieces.length).toBeGreaterThan(0);
	}, 60_000);

	it('keep each wall under its cap; draw near the eye only, no coarse copies; the stains flat', () => {
		const layout = macrossCity(7);
		for (const a of alleys(layout, [], { lowPower: false }))
			expect(
				alleyTriangles(a.pieces.filter((p) => !PIPE_PIECES.includes(p.item)))
			).toBeLessThanOrEqual(ALLEYS.triangles);
		for (const item of ['alleyprops/dumpster', 'alleyprops/bags', 'alleyprops/oil'] as const) {
			expect(reachOf(item, false)).toBeLessThanOrEqual(60);
			expect(standInsOf(item, false)).toEqual([]);
		}
		for (const item of STAIN_ITEMS) expect(ITEM_SIZES[item]![1]).toBe(0);
	});
});
