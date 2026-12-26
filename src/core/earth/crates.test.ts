import { describe, expect, it } from 'vitest';
import { breakKindOf } from '../city/breakables';
import { doorwayAt } from '../city/doorways';
import { dressCity, footprint } from '../city/dressing';
import { SIDEWALK } from '../city/layout';
import { cityLayout } from '../city/simCity';

const town = (seed: number) => cityLayout('?biome=earth', seed);

describe('crates left in the Earth town (#2896)', () => {
	it.each([1, 5, 42, 77])('stand by some houses, in nobody’s way (seed %i)', (seed) => {
		const layout = town(seed);
		const all = dressCity(layout, { lowPower: false });
		// The barricades (#3270) are debris.test's.
		const crates = all.filter((p) => breakKindOf(p.item) === 'heap' && !p.barricade);
		expect(crates.length).toBeGreaterThanOrEqual(5);
		expect(crates.length).toBeLessThanOrEqual(layout.buildings.length * 2);
		for (const c of crates) {
			const r = footprint(c.item, c.scale);
			for (const { lot } of layout.buildings)
				expect(
					c.x > lot.x0 - 0.4 && c.x < lot.x1 + 0.4 && c.z > lot.z0 - 0.4 && c.z < lot.z1 + 0.4,
					'in a house'
				).toBe(false);
			for (const s of layout.streets) {
				const [along, across] = s.axis === 'x' ? [c.x, c.z] : [c.z, c.x];
				const on = along > s.from - r && along < s.to + r;
				expect(on && Math.abs(across - s.at) < s.width / 2 + SIDEWALK, 'on a street').toBe(false);
			}
			expect(doorwayAt(layout, c.x, c.z, r * 0.8), 'before a door').toBeNull();
			for (const o of all)
				if (o !== c && breakKindOf(o.item) !== 'heap')
					expect(Math.hypot(o.x - c.x, o.z - c.z), `beside ${o.item}`).toBeGreaterThan(r);
		}
		// The same ones on a phone: they are met, not only seen.
		const phone = dressCity(layout, { lowPower: true });
		expect(phone.filter((p) => breakKindOf(p.item) === 'heap' && !p.barricade)).toEqual(crates);
	});
});
