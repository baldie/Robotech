// What the shops left in the evacuation (#1212), shared by two test files (#472):
//
//   evacuationGoods.test.ts        a seeded sample of cities, in `npm run ci:fast`;
//   evacuationGoods.sweep.test.ts  more cities, the exhaustive sweep, in `npm test`,
//                                  `npm run ci` and CI's `ci` job.
//
// Every city at both powers, with the shops' things and without them: the old
// kinds' spots never move, the new kinds stand outside the shops (a MARKET's,
// a bakery's and a cafe's most, #1280), each within its triangle budget and
// its reach, a tipped cart, stool or menu board on the ground. The glass and doors are evacuationWalls.checks.ts's, for every kind.
//
// Not a test file itself: it only registers tests when one of those calls it.
import { expect, it } from 'vitest';
import { Breakables } from './breakables';
import { dressCity } from './dressing';
import {
	evacuate,
	MAX_THINGS_PER_BLOCK,
	MAX_THINGS_PER_BLOCK_LOW,
	OLD_THING_KINDS,
	PAVEMENT,
	THING_REACH,
	type Evacuation
} from './evacuation';
import {
	FRONT_KINDS,
	FRONT_THINGS,
	frontAt,
	GOODS_KINDS,
	GOODS_SCALE,
	GOODS_TRIANGLE_CAP,
	goodsItem,
	goodsPlacements,
	SHOP_NEAR,
	shopFronts,
	TIPPED
} from './evacuationGoods';
import { itemSize, itemTriangles } from './kits';
import type { CityLayout } from './layout';

export interface EvacuationGoodsChecks {
	readonly cities: readonly CityLayout[];
	/** The fewest shop things the checks must have met, so they never pass on nothing. */
	readonly minGoods: number;
}

interface Run {
	readonly city: CityLayout;
	readonly lowPower: boolean;
	readonly shops: Evacuation;
	readonly old: Evacuation;
}

export function evacuationGoodsChecks({ cities, minGoods }: EvacuationGoodsChecks): void {
	let cache: Run[] | null = null;
	const runs = (): Run[] =>
		(cache ??= cities.flatMap((city) =>
			[false, true].map((lowPower) => {
				const placed = dressCity(city, { lowPower });
				return {
					city,
					lowPower,
					shops: evacuate(city, { lowPower }, placed),
					old: evacuate(city, { lowPower, things: 'old' }, placed)
				};
			})
		));
	const tag = (r: Run) => `seed ${r.city.seed}${r.lowPower ? ' low' : ''}`;

	it('leaves the old kinds alone with `old`, and every old spot where it was with `shops`', () => {
		const offenders: string[] = [];
		for (const r of runs()) {
			for (const t of r.old.things)
				if (!OLD_THING_KINDS.includes(t.kind)) offenders.push(`${tag(r)}: old has a ${t.kind}`);
			// The same spots, in the same order: a shop's thing only takes an old one's place.
			r.old.things.forEach((o, i) => {
				const n = r.shops.things[i];
				if (!n || n.x !== o.x || n.z !== o.z || n.yaw !== o.yaw || n.block !== o.block)
					offenders.push(`${tag(r)}: thing ${i} moved`);
				else if (n.kind !== o.kind && !GOODS_KINDS.includes(n.kind))
					offenders.push(`${tag(r)}: thing ${i} became a ${n.kind}`);
			});
			// Nothing else in the evacuation changes.
			expect(r.shops.cars, tag(r)).toEqual(r.old.cars);
			expect(r.shops.smokes, tag(r)).toEqual(r.old.smokes);
			expect(r.shops.debris, tag(r)).toEqual(r.old.debris);
		}
		expect(offenders.slice(0, 10)).toEqual([]);
	});

	it('lays the shops’ things outside the shops, a MARKET’s, bakery’s and cafe’s most, within each block’s cap', () => {
		const offenders: string[] = [];
		let goods = 0,
			byShops = 0,
			byFronts = 0;
		for (const r of runs()) {
			const fronts = shopFronts(r.city);
			const cap = r.lowPower ? MAX_THINGS_PER_BLOCK_LOW : MAX_THINGS_PER_BLOCK;
			const perBlock = new Map<number, number>();
			for (const t of r.shops.things) perBlock.set(t.block, (perBlock.get(t.block) ?? 0) + 1);
			for (const [block, n] of perBlock)
				if (n > cap) offenders.push(`${tag(r)}: block ${block} has ${n}`);
			r.shops.things.forEach((t, i) => {
				if (!GOODS_KINDS.includes(t.kind)) return;
				goods++;
				const at = frontAt(fronts, t.x, t.z);
				if (at !== 'street') byShops++;
				// Past the old things: laid before a MARKET (a cart or a basket), a bakery
				// (a tray or a menu board) or a cafe (a stool or a menu board), #1280.
				if (i >= r.old.things.length) {
					const own = r.city.signs.filter(
						(s) =>
							!s.roof &&
							FRONT_KINDS[s.label] !== undefined &&
							Math.hypot(s.x - t.x, s.z - t.z) < SHOP_NEAR
					);
					const fits = own.some((s) => {
						const k = FRONT_KINDS[s.label]!;
						const kinds: readonly string[] =
							k === 'market' ? ['cart', 'basket'] : FRONT_THINGS[k].kinds;
						return kinds.includes(t.kind);
					});
					if (!own.length) offenders.push(`${tag(r)}: ${t.kind} ${i} by no shop of its own`);
					else byFronts++;
					if (own.length && !fits) offenders.push(`${tag(r)}: a ${t.kind} before the wrong shop`);
				}
				if (t.tipped && TIPPED[t.kind] === undefined)
					offenders.push(`${tag(r)}: a tipped ${t.kind}`);
			});
			// Fewer on a phone.
			if (!r.lowPower) continue;
			const desktop = runs().find((q) => q.city === r.city && !q.lowPower)!;
			if (r.shops.things.length >= desktop.shops.things.length)
				offenders.push(`${tag(r)}: as many on a phone`);
		}
		expect(offenders.slice(0, 10)).toEqual([]);
		expect(goods).toBeGreaterThanOrEqual(minGoods);
		// Most stand outside a shop, and those laid before a shop of their own make up a good share.
		expect(byShops / goods).toBeGreaterThan(0.6);
		expect(byFronts / goods).toBeGreaterThan(0.3);
	});

	it('draws each shop thing as a kit item under its budget, inside its reach, on the ground', () => {
		const offenders: string[] = [];
		let tipped = 0,
			upright = 0;
		for (const r of runs()) {
			const goods = r.shops.things.filter((t) => GOODS_KINDS.includes(t.kind));
			const placed = goodsPlacements(r.shops.things);
			expect(placed.length, tag(r)).toBe(goods.length);
			expect(goodsPlacements(r.old.things), tag(r)).toEqual([]);
			goods.forEach((t, i) => {
				const p = placed[i]!;
				const at = `${tag(r)} ${t.kind} at ${t.x.toFixed(1)},${t.z.toFixed(1)}`;
				if (p.item !== goodsItem(t)) offenders.push(`${at}: drawn as ${p.item}`);
				if (itemTriangles(p.item) > GOODS_TRIANGLE_CAP)
					offenders.push(`${at}: ${itemTriangles(p.item)} triangles`);
				if (t.y !== PAVEMENT) offenders.push(`${at}: off the pavement`);
				const [w, h, d] = itemSize(p.item).map((v) => v * GOODS_SCALE) as [number, number, number];
				// Its plan's corners, turned by its yaw: a tipped cart's depth is its height.
				const across = w / 2,
					along = t.tipped ? h / 2 : d / 2;
				const reach = Math.hypot(across, along);
				if (reach > THING_REACH[t.kind])
					offenders.push(`${at}: ${reach.toFixed(2)} m past its reach`);
				if (t.tipped) {
					tipped++;
					// Centred on the spot: its foot half its height behind it, along its yaw.
					const back = Math.hypot(p.x - t.x, p.z - t.z);
					if (Math.abs(back - h / 2) > 1e-6) offenders.push(`${at}: lies off its spot`);
					// Resting on its depth: the tip lays its depth upright, half below its origin.
					if (p.tip !== Math.PI / 2 || Math.abs((p.rise ?? 0) - d / 2) > 1e-6)
						offenders.push(`${at}: not on its side`);
				} else {
					upright++;
					if (p.tip || p.rise || p.x !== t.x || p.z !== t.z)
						offenders.push(`${at}: not where it stands`);
				}
			});
			// A cart or hand truck topples as the bicycle does, a menu board as the street's
			// own (#1280); one on its side stays as it lies.
			const breaks = new Breakables(placed, { lowPower: r.lowPower });
			const standing = placed.filter(
				(p) =>
					!p.tip &&
					(p.item === 'marketprops/cart' ||
						p.item === 'marketprops/handtruck' ||
						p.item === 'street/aboard')
			).length;
			if (breaks.total.pole !== standing)
				offenders.push(`${tag(r)}: ${breaks.total.pole} breakable, ${standing} standing`);
		}
		expect(offenders.slice(0, 10)).toEqual([]);
		expect(tipped).toBeGreaterThan(0);
		expect(upright).toBeGreaterThan(tipped);
	});
}
