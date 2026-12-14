/**
 * The checks behind breakProps.test and breakProps.sweep.test (#1210, the city
 * upgrade's slice N1): the street's heaps of crates, cartons and pallets that
 * break into a drawn heap stand exactly where the old boxes stood, spaced as
 * they were, so nothing else in the city moves (the evacuation's jams and
 * things included); each is no heavier than the box it stands for; and under
 * `?breakprops=old` (or the old props, `withOldProps`) the heaps are the old boxes again.
 */
import { expect, it } from 'vitest';
import { breakKindOf } from './breakables';
import { dressCity, heapItem, type Placement } from './dressing';
import { evacuate } from './evacuation';
import { itemTriangles } from './kits';
import { withOldBreakProps, withOldProps, type CityLayout } from './layout';

/** Every way the old box can come out (a tote: a crate, small or large). */
const MAKES = (box: Placement['item']) =>
	new Set([heapItem(box, () => 0), heapItem(box, () => 0.99)]);

/** Each placement as a line that leaves out what a heap is allowed to change. */
const spot = (p: Placement) =>
	`${p.x.toFixed(4)} ${p.z.toFixed(4)} ${p.yaw.toFixed(4)} ${p.scale} ${p.prop}`;

export function breakPropChecks(cities: readonly CityLayout[], min: number): void {
	for (const lowPower of [false, true])
		for (const city of cities) {
			const tag = `seed ${city.seed}${lowPower ? ' low' : ''}`;
			it(`${tag}: stands a breaking heap where each old box stood, nothing else moved`, () => {
				const old = dressCity(withOldBreakProps(city), { lowPower });
				const now = dressCity(city, { lowPower });
				expect(now.map(spot), tag).toEqual(old.map(spot));
				let heaps = 0;
				const offenders: string[] = [];
				now.forEach((p, i) => {
					const was = old[i]!;
					if (p.item === was.item) {
						if (p.item.startsWith('boxes/')) offenders.push(`${p.item} left as it was`);
						if (p.clearAs) offenders.push(`${p.item} keeps another's room`);
						return;
					}
					heaps++;
					if (!MAKES(was.item).has(p.item)) offenders.push(`${was.item} became ${p.item}`);
					if (breakKindOf(p.item) !== 'heap') offenders.push(`${p.item} does not break`);
					// Spaced as the box it stands for.
					if (p.clearAs !== was.item) offenders.push(`${p.item} spaced as ${p.clearAs}`);
					// No heavier than it.
					if (itemTriangles(p.item) > itemTriangles(was.item))
						offenders.push(`${p.item} heavier than ${was.item}`);
				});
				expect(offenders, tag).toEqual([]);
				expect(heaps, tag).toBeGreaterThanOrEqual(lowPower ? Math.floor(min / 3) : min);
				// The evacuation lays out round the boxes' room: the same jams, things and debris.
				const a = evacuate(withOldBreakProps(city), { lowPower }, old);
				const b = evacuate(city, { lowPower }, now);
				expect(b.cars.map(spot), tag).toEqual(a.cars.map(spot));
				expect(b.things, tag).toEqual(a.things);
				expect(b.debris, tag).toEqual(a.debris);
			});
		}
	it('keeps the old boxes with the old props and ?breakprops=old', () => {
		const city = cities[0]!;
		for (const layout of [withOldProps(city), withOldBreakProps(city)])
			expect(
				dressCity(layout, { lowPower: false }).filter((p) => p.item.startsWith('breakprops/'))
			).toEqual([]);
	});
}
