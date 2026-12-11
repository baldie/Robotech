// The grove (#632): Lux Art Studios' ten trees in place of the old pack's.
import { describe, expect, it } from 'vitest';
import { seeded } from '../breach/random';
import { dressCity, pickTree, plantedTrees } from './dressing';
import { GROVE_TREES, isTreeItem, itemTriangles, type ItemRef } from './kits';
import { macrossCity } from './levels';
import { pickTrees } from './pick';
import { standInsOf } from './budget';

const OLD: readonly ItemRef[] = ['trees/pine', 'trees/fir', 'trees/spruce'];

describe('pickTrees (#632)', () => {
	it('is the grove unless the link says old', () => {
		expect(pickTrees('')).toBe('grove');
		expect(pickTrees('?trees=old')).toBe('old');
		expect(pickTrees('?trees=OLD')).toBe('old');
		expect(pickTrees('?trees=x')).toBe('grove');
	});
});

describe('pickTree (#632)', () => {
	it('draws once, and keeps the clearance of the old tree that draw picks', () => {
		const a = seeded(7),
			b = seeded(7);
		for (let i = 0; i < 50; i++) {
			const grove = pickTree(a, 'grove');
			const old = pickTree(b, 'old');
			expect(grove.clearAs).toBe(old.item);
			expect(grove.item.startsWith('grove/')).toBe(true);
		}
		expect(a()).toBe(b());
	});

	it('reaches every species of the ten', () => {
		const rnd = seeded(3);
		const seen = new Set<string>();
		for (let i = 0; i < 400; i++) seen.add(pickTree(rnd, 'grove').item);
		expect([...seen].sort()).toEqual(GROVE_TREES.map((id) => `grove/${id}`).sort());
	});
});

describe('the city with the grove (#632)', () => {
	const layout = macrossCity(5);
	const grove = dressCity(layout, { lowPower: false });
	const old = dressCity(layout, { lowPower: false, trees: 'old' });

	it('stands a tree everywhere the old trees stood, and moves nothing else', () => {
		expect(grove).toHaveLength(old.length);
		grove.forEach((p, i) => {
			const q = old[i]!;
			expect(isTreeItem(p.item)).toBe(isTreeItem(q.item));
			if (!isTreeItem(p.item)) expect(p).toEqual(q);
			else expect([p.x, p.y, p.z, p.yaw]).toEqual([q.x, q.y, q.z, q.yaw]);
		});
	});

	it('is a mix of species, the same each time for a seed, the median and planters included', () => {
		const trees = grove.filter((p) => isTreeItem(p.item));
		expect(trees.every((p) => p.item.startsWith('grove/'))).toBe(true);
		expect(new Set(trees.map((p) => p.item)).size).toBe(GROVE_TREES.length);
		expect(dressCity(layout, { lowPower: false })).toEqual(grove);
		expect(plantedTrees(layout).every((p) => p.item.startsWith('grove/'))).toBe(true);
	});

	it('costs no more than the lightest old tree, at every reach', () => {
		const lightest = (suffix: string) =>
			Math.min(...OLD.map((t) => itemTriangles(`${t}${suffix}` as ItemRef)));
		for (const id of GROVE_TREES) {
			const item = `grove/${id}` as ItemRef;
			expect(itemTriangles(item)).toBeLessThanOrEqual(lightest(''));
			const stands = standInsOf(item, false);
			expect(stands.map((s) => s.item)).toEqual([`${item}.mid`, `${item}.far`]);
			expect(itemTriangles(stands[0]!.item)).toBeLessThanOrEqual(lightest('.mid'));
			expect(itemTriangles(stands[1]!.item)).toBeLessThanOrEqual(lightest('.far'));
			expect(standInsOf(item, true)).toEqual(
				standInsOf('trees/pine', true).map((s) => ({
					...s,
					item: s.item.replace('trees/pine', item) as ItemRef
				}))
			);
		}
	});
});
