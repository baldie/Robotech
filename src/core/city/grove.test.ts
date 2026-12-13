// The grove (#632): Lux Art Studios' ten trees in place of the old pack's.
import { describe, expect, it } from 'vitest';
import { seeded } from '../breach/random';
import { dressCity, pickTree, plantedTrees } from './dressing';
import { GROVE_TREES, isTreeItem, itemTriangles, type ItemRef } from './kits';
import { macrossCity } from './levels';
import { standInsOf } from './budget';
import { ACCENT_TREES } from './streetProps';

const OLD: readonly ItemRef[] = ['trees/pine', 'trees/fir', 'trees/spruce'];

describe('pickTree (#632)', () => {
	it('draws once, and keeps the clearance of an old pack tree', () => {
		const a = seeded(7),
			b = seeded(7);
		for (let i = 0; i < 50; i++) {
			const t = pickTree(a);
			expect(t.item.startsWith('grove/')).toBe(true);
			expect(OLD).toContain(t.clearAs);
			b();
		}
		expect(a()).toBe(b());
	});

	it('reaches every species of the ten', () => {
		const rnd = seeded(3);
		const seen = new Set<string>();
		for (let i = 0; i < 400; i++) seen.add(pickTree(rnd).item);
		expect([...seen].sort()).toEqual(GROVE_TREES.map((id) => `grove/${id}`).sort());
	});
});

describe('the city with the grove (#632)', () => {
	const layout = macrossCity(5);
	const grove = dressCity(layout, { lowPower: false });

	it('is a mix of species, the same each time for a seed, the median and planters included', () => {
		// The grove, but for the Japanese Street pack's accent trees (#1045, the spec's E5).
		const accent = (item: string) => (ACCENT_TREES as readonly string[]).includes(item);
		const trees = grove.filter((p) => isTreeItem(p.item) && !accent(p.item));
		expect(trees.every((p) => p.item.startsWith('grove/'))).toBe(true);
		expect(new Set(trees.map((p) => p.item)).size).toBe(GROVE_TREES.length);
		expect(dressCity(layout, { lowPower: false })).toEqual(grove);
		expect(plantedTrees(layout).every((p) => p.item.startsWith('grove/') || accent(p.item))).toBe(
			true
		);
		// The grove stays the street tree: the accents are a few.
		const all = grove.filter((p) => isTreeItem(p.item));
		expect(all.filter((p) => accent(p.item)).length).toBeLessThan(all.length / 3);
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
