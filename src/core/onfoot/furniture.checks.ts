// Every piece the pilot runs into is a piece that is drawn (#1251), shared by
// two test files (#472):
//
//   furniture.drawn.test.ts    a seeded sample of buildings, in `npm run ci:fast`;
//   furniture.sweep.test.ts    every building of two cities, intact and wrecked.
//
// A collider is a placement core/onfoot/furniture boxes (the office floor's,
// core/city/wreck officeFloor; the shop units' fixtures, core/city/shopFit;
// and the shop shelves', core/onfoot/shelfGoods).
// It is drawn only if its item comes from a kit its view loads
// (core/city/office officeKits; the shelves' `shopgoods`) and the kit has a
// model of it with triangles. The render side of the same promise, that one
// set's thin instances never take another's place on a shared kit model, is
// render/city/kitView.test.ts.
//
// Not a test file itself: it only registers tests when one of those calls it.
import { expect, it } from 'vitest';
import type { Placement } from '../city/dressing';
import type { Interior } from '../city/interior';
import { ITEM_TRIANGLES, type KitId } from '../city/kits';
import type { CityLayout } from '../city/layout';
import { officeKits } from '../city/office';
import { shopFitOf } from '../city/shopFit';
import { officeFloor } from '../city/wreck';
import { boxOf } from './furniture';
import { shelvesOf } from './shelfGoods';

/** The kit the shop shelves are drawn from (render/city/shelfGoodsView). */
const SHELF_KITS: readonly KitId[] = ['shopgoods'];

/** The colliders on floor `k` with nothing drawn for them, as `id/k item: why`. */
export function undrawnColliders(inside: Interior, k: number, wrecked: boolean): string[] {
	const floor = inside.floors[k]!;
	const out: string[] = [];
	const check = (list: readonly Placement[], kits: readonly KitId[]) => {
		for (const p of list) {
			if (!boxOf(p, floor)) continue;
			const kit = p.item.split('/')[0] as KitId;
			const where = `${inside.id}/${k}${wrecked ? ' wrecked' : ''} ${p.item}`;
			if (!kits.includes(kit)) out.push(`${where}: its kit is not loaded by the view`);
			else if (!((ITEM_TRIANGLES[p.item] ?? 0) > 0)) out.push(`${where}: no model in its kit`);
			else if (!(p.scale > 0)) out.push(`${where}: drawn at scale ${p.scale}`);
		}
	};
	check([...officeFloor(inside, k, wrecked), ...shopFitOf(inside, k)], officeKits(inside));
	check(shelvesOf(inside, k), SHELF_KITS);
	return out;
}

export interface DrawnChecks {
	readonly city: CityLayout;
	readonly interiorFor: (id: number) => Interior;
	readonly ids: readonly number[];
	/** The fewest colliders the check must have seen, so an empty city cannot pass it. */
	readonly minColliders: number;
	/** Milliseconds the test may take: a whole city's floors, twice, take tens of seconds. */
	readonly timeout?: number;
}

export function registerDrawnChecks({
	interiorFor,
	ids,
	minColliders,
	timeout
}: DrawnChecks): void {
	it(
		'every furniture collider has a drawn piece, intact and wrecked (#1251)',
		() => {
			const offenders: string[] = [];
			let colliders = 0;
			for (const id of ids) {
				const inside = interiorFor(id);
				inside.floors.forEach((floor, k) => {
					for (const wrecked of [false, true]) {
						for (const p of [...officeFloor(inside, k, wrecked), ...shopFitOf(inside, k)])
							if (boxOf(p, floor)) colliders++;
						offenders.push(...undrawnColliders(inside, k, wrecked));
					}
				});
			}
			expect(offenders).toEqual([]);
			expect(colliders).toBeGreaterThan(minColliders);
		},
		timeout
	);
}
