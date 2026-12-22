/**
 * The checks behind breakProps.test and breakProps.sweep.test (#1210, the city
 * upgrade's slice N1, standard since David's verdict on #1385): the street's
 * heaps of crates, cartons and pallets that break into a drawn heap each stand
 * for one of the old boxes, spaced as it was (`clearAs`), so nothing else in the
 * city moves; each is no heavier than the box it stands for; and with the old
 * props (`withOldProps`, the world goldens') the heaps are the old boxes again.
 * The `?breakprops=old` switch, and the side-by-side check against it, went with
 * the verdict.
 */
import { expect, it } from 'vitest';
import { breakKindOf } from './breakables';
import { dressCity, heapItem, type Placement } from './dressing';
import { itemTriangles } from './kits';
import { withOldProps, type CityLayout } from './layout';

/** Every way the old box can come out (a tote: a crate, small or large). */
const MAKES = (box: Placement['item']) =>
	new Set([heapItem(box, () => 0), heapItem(box, () => 0.99)]);

export function breakPropChecks(cities: readonly CityLayout[], min: number): void {
	for (const lowPower of [false, true])
		for (const city of cities) {
			const tag = `seed ${city.seed}${lowPower ? ' low' : ''}`;
			it(`${tag}: stands a breaking heap for an old box, spaced as it was`, () => {
				const now = dressCity(city, { lowPower });
				let heaps = 0;
				const offenders: string[] = [];
				for (const p of now) {
					if (p.item.startsWith('boxes/')) offenders.push(`${p.item} left as it was`);
					if (!p.item.startsWith('breakprops/')) continue;
					heaps++;
					const was = p.clearAs;
					if (!was || !was.startsWith('boxes/')) {
						offenders.push(`${p.item} spaced as ${was}`);
						continue;
					}
					if (!MAKES(was).has(p.item)) offenders.push(`${was} became ${p.item}`);
					if (breakKindOf(p.item) !== 'heap') offenders.push(`${p.item} does not break`);
					// No heavier than the box it stands for.
					if (itemTriangles(p.item) > itemTriangles(was))
						offenders.push(`${p.item} heavier than ${was}`);
				}
				expect(offenders, tag).toEqual([]);
				expect(heaps, tag).toBeGreaterThanOrEqual(lowPower ? Math.floor(min / 3) : min);
			});
		}
	it('keeps the old boxes with the old props', () => {
		const city = cities[0]!;
		expect(
			dressCity(withOldProps(city), { lowPower: false }).filter((p) =>
				p.item.startsWith('breakprops/')
			)
		).toEqual([]);
	});
}
