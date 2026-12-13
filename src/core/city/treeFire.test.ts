import { describe, expect, it } from 'vitest';
import { seeded } from '../breach/random';
import { burnAt, charAt, TREE_FIRE, TreeFires } from './treeFire';
import { pickTreeFire } from './pick';
import { EXPERIMENTS } from '../experiments';
import { breakKindOf, treeHealth } from './breakables';
import { standInsOf } from './budget';
import { ITEM_SIZES, isTreeItem, itemSize, type ItemRef } from './kits';
import { ACCENT_TREES } from './streetProps';

const lying = (x: number) => ({ foot: { x, y: 0.5, z: 0 }, top: { x: x + 8, y: 0.6, z: 0 } });

describe('a burning tree (#480)', () => {
	it('chars from whole to black, flames out before the smoke', () => {
		expect(charAt(-1)).toBe(0);
		expect(charAt(0)).toBe(0);
		expect(charAt(TREE_FIRE.charS / 2)).toBeGreaterThan(0.5);
		expect(charAt(TREE_FIRE.charS)).toBe(1);
		expect(charAt(1000)).toBe(1);
		expect(burnAt(-0.1)).toEqual({ flame: false, smoke: false });
		expect(burnAt(1)).toEqual({ flame: true, smoke: true });
		expect(burnAt(TREE_FIRE.flameS + 1)).toEqual({ flame: false, smoke: true });
		expect(burnAt(TREE_FIRE.smokeS)).toEqual({ flame: false, smoke: false });
		expect(TREE_FIRE.flameS).toBeLessThan(TREE_FIRE.smokeS);
	});

	it('burns along the trunk where it lies, then goes out and frees its slot', () => {
		const fires = new TreeFires<string>(false, seeded(1));
		fires.ignite('a', 0);
		let t = 0;
		for (; t < 5; t += 1 / 60) fires.frame(t, 1 / 60, () => lying(10));
		expect(fires.system.liveCount).toBeGreaterThan(10);
		// Every puff born along the trunk, from x = 10 to 18, give or take the spread and the wind.
		const d = fires.system.data;
		for (let i = 0; i < fires.system.liveCount; i++) {
			const x = d[fires.system.live[i]! * 15]!;
			expect(x).toBeGreaterThan(10 - 2);
			expect(x).toBeLessThan(18 + 2);
		}
		for (; t < TREE_FIRE.smokeS + 8; t += 1 / 30) fires.frame(t, 1 / 30, () => lying(10));
		expect(fires.lit).toBe(0);
		expect(fires.system.liveCount).toBe(0);
	});

	it('holds a fixed pool: past its slots the oldest fire gives way', () => {
		const fires = new TreeFires<number>(true, seeded(2));
		const slots = TREE_FIRE.slots.lowPower;
		const cap = TREE_FIRE.cap.lowPower;
		expect(fires.capacity).toBe(slots * (cap.flame * TREE_FIRE.flames.length + cap.smoke));
		for (let k = 0; k <= slots; k++) fires.ignite(k, k * 0.1);
		expect(fires.lit).toBe(slots);
		expect(fires.has(0)).toBe(false);
		expect(fires.has(slots)).toBe(true);
		for (let t = 1; t < 6; t += 1 / 60) {
			fires.frame(t, 1 / 60, (k) => lying(k * 20));
			expect(fires.system.liveCount).toBeLessThanOrEqual(fires.capacity);
		}
		fires.clear();
		expect(fires.lit).toBe(0);
		expect(fires.system.liveCount).toBe(0);
	});

	it('keeps the city inside its budgets: a few hundred puffs at most, two triangles each', () => {
		const desktop = new TreeFires<number>(false, seeded(3));
		const phone = new TreeFires<number>(true, seeded(3));
		expect(2 * desktop.capacity).toBeLessThanOrEqual(600);
		expect(2 * phone.capacity).toBeLessThanOrEqual(200);
	});

	it('drops a fire whose tree is gone (a new city)', () => {
		const fires = new TreeFires<string>(false, seeded(4));
		fires.ignite('a', 0);
		fires.frame(1, 1, () => null);
		expect(fires.lit).toBe(0);
	});
});

describe('every tree burns (#1045)', () => {
	const items = Object.keys(ITEM_SIZES) as ItemRef[];
	const trees = items.filter((i) => breakKindOf(i) === 'tree');

	it('makes every tree of every kit, the accent trees included, a tree that burns and chars', () => {
		expect(trees).toEqual(expect.arrayContaining([...ACCENT_TREES]));
		for (const item of trees) {
			// Charred by the prop shader (render/city/props.ts charrable), at every range.
			expect(isTreeItem(item), item).toBe(true);
			for (const lowPower of [false, true])
				for (const s of standInsOf(item, lowPower)) expect(isTreeItem(s.item), s.item).toBe(true);
			// Shot down in a sensible number of rounds.
			expect(treeHealth(itemSize(item)[1]), item).toBeGreaterThan(0);
		}
	});

	it('knows no tree by name that does not break as one', () => {
		expect(items.filter((i) => isTreeItem(i) && breakKindOf(i) !== 'tree')).toEqual([]);
	});
});

describe('the kill switch', () => {
	it('is standard; ?treefire=off turns it off (debug), never an Options entry', () => {
		expect(pickTreeFire('')).toBe(true);
		expect(pickTreeFire('?treefire=on')).toBe(true);
		expect(pickTreeFire('?treefire=off')).toBe(false);
		expect(pickTreeFire('?treefire=0')).toBe(false);
		expect(EXPERIMENTS.some((e) => e.param === 'treefire')).toBe(false);
	});
});
