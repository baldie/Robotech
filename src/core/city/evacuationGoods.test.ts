import { describe, expect, it } from 'vitest';
import { EXPERIMENTS } from '../experiments';
import { breakKindOf, UNBREAKABLE } from './breakables';
import { OLD_THING_KINDS, THING_REACH, type ThingKind } from './evacuation';
import { evacuationGoodsChecks } from './evacuationGoods.checks';
import {
	GOODS_ITEMS,
	GOODS_KINDS,
	GOODS_KIT,
	GOODS_TRIANGLE_CAP,
	frontAt,
	goodsItem,
	shopThing
} from './evacuationGoods';
import {
	INDOOR_KITS,
	itemSize,
	itemTriangles,
	KIT_IDS,
	SEALED_KITS,
	type ItemRef,
	type KitId
} from './kits';
import { macrossCity } from './levels';
import { pickEvacThings } from './pick';
import { THING_SOLIDS } from './solids';

const ALL_KINDS: readonly ThingKind[] = [...OLD_THING_KINDS, ...GOODS_KINDS];
const ITEMS: readonly ItemRef[] = Object.values(GOODS_ITEMS).flat();

describe('what the shops left in the evacuation (#1212)', () => {
	it('gives every kind a reach and a rule for the pilot', () => {
		for (const k of ALL_KINDS) {
			expect(THING_REACH[k], k).toBeGreaterThan(0);
			expect(THING_SOLIDS[k], k).toBeDefined();
		}
		expect(Object.keys(THING_REACH).sort()).toEqual([...ALL_KINDS].sort());
	});

	it('draws the new kinds from kits the street loads, each under 700 triangles, the old as shapes', () => {
		expect(KIT_IDS).toContain(GOODS_KIT);
		expect(SEALED_KITS).toContain(GOODS_KIT);
		// A MARKET's from the sealed kit; a bakery's and a cafe's (#1280) from kits the
		// street already draws, never one fetched only indoors.
		for (const kind of ['cart', 'basket', 'handtruck', 'box'] as const)
			for (const item of GOODS_ITEMS[kind])
				expect(item.startsWith(`${GOODS_KIT}/`), item).toBe(true);
		for (const item of ITEMS) {
			const kit = item.split('/')[0] as KitId;
			expect(KIT_IDS, item).toContain(kit);
			expect(INDOOR_KITS, item).not.toContain(kit);
			expect(itemSize(item), item).toBeDefined();
			expect(itemTriangles(item), item).toBeLessThanOrEqual(GOODS_TRIANGLE_CAP);
		}
		for (const kind of GOODS_KINDS)
			for (const variant of [0, 0.49, 0.5, 0.999])
				expect(ITEMS, `${kind} ${variant}`).toContain(goodsItem({ kind, variant }));
		for (const kind of OLD_THING_KINDS) expect(goodsItem({ kind, variant: 0.5 })).toBeNull();
	});

	it('gives every kit item a way to break, or a line on why it stands, never both', () => {
		for (const item of ITEMS)
			expect(breakKindOf(item) !== null, item).not.toBe(!!UNBREAKABLE[item]);
		// A cart squashes over as the bicycle does.
		expect(breakKindOf('marketprops/cart')).toBe(breakKindOf('jsprops/bicycle'));
	});

	it('gives a bakery trays and a cafe stools, each with a menu board, and lays some down (#1280)', () => {
		const kinds = (label: string) => {
			let rolls = 7;
			const rnd = () => ((rolls = (rolls * 9301 + 49297) % 233280), rolls / 233280);
			const seen = new Map<string, { n: number; tipped: number }>();
			for (let i = 0; i < 2000; i++) {
				const t = shopThing(rnd, [{ x: 0, z: 0, label }], 1, 0);
				if (!t) continue;
				const s = seen.get(t.kind) ?? { n: 0, tipped: 0 };
				s.n++;
				if (t.tipped.tipped) s.tipped++;
				seen.set(t.kind, s);
			}
			return seen;
		};
		const bakery = kinds('BAKERY'),
			cafe = kinds('CAFE');
		expect(bakery.get('tray')!.n).toBeGreaterThan(bakery.get('menu')!.n);
		expect(bakery.has('stool')).toBe(false);
		expect(cafe.get('stool')!.n).toBeGreaterThan(cafe.get('tray')!.n);
		expect(cafe.has('cart')).toBe(false);
		// Stools and menu boards go over; trays never.
		expect(cafe.get('stool')!.tipped).toBeGreaterThan(0);
		expect(cafe.get('menu')!.tipped).toBeGreaterThan(0);
		expect(bakery.get('tray')!.tipped).toBe(0);
	});

	it('weighs a MARKET’s pavement most, a plain street least', () => {
		const fronts = [
			{ x: 0, z: 0, label: 'MARKET' },
			{ x: 100, z: 0, label: 'BOOKS' }
		];
		expect(frontAt(fronts, 3, 2)).toBe('market');
		expect(frontAt(fronts, 103, 2)).toBe('shop');
		expect(frontAt(fronts, 50, 0)).toBe('street');
		// A bakery, a deli, a cafe, a diner and a noodle bar have things of their own (#1280).
		const own = ['BAKERY', 'DELI', 'CAFE', 'DINER', 'NOODLES'].map((label) =>
			frontAt([{ x: 0, z: 0, label }], 1, 1)
		);
		expect(own).toEqual(['bakery', 'bakery', 'cafe', 'cafe', 'cafe']);
		const share = (x: number) => {
			let rolls = 0;
			const rnd = () => ((rolls = (rolls * 9301 + 49297) % 233280), rolls / 233280);
			let n = 0;
			for (let i = 0; i < 2000; i++) if (shopThing(rnd, fronts, x, 0)) n++;
			return n / 2000;
		};
		expect(share(0)).toBeGreaterThan(share(100));
		expect(share(100)).toBeGreaterThan(share(50));
	});

	it('is standard, with `?evacthings=old` and an Experimental entry for the five old kinds', () => {
		expect(pickEvacThings('')).toBe('shops');
		expect(pickEvacThings('?evacthings=old')).toBe('old');
		const entry = EXPERIMENTS.find((e) => e.param === 'evacthings');
		expect(entry?.issue).toBe(1212);
	});

	evacuationGoodsChecks({ cities: [macrossCity(5)], minGoods: 15 });
});
