import { describe, expect, it } from 'vitest';
import { createInteriors } from './interior';
import {
	AISLE,
	drawnTriangles,
	FLOOR_TRIANGLES,
	floorArea,
	overlaps,
	planOfficeFloor,
	siteOf
} from './office';
import { macrossCity } from './city.fixtures';

const city = macrossCity(5);
const interiors = createInteriors(city, 64);

describe('office sections, every building (#356)', () => {
	it('keep aisles between sections, stand off the walls, and hold each floor to its budget', () => {
		const tight: string[] = [];
		const stuck: string[] = [];
		const heavy: string[] = [];
		let floors = 0;
		for (let id = 0; id < city.buildings.length; id++) {
			const inside = interiors.interiorFor(id);
			inside.floors.forEach((floor, k) => {
				const site = siteOf(inside, floor);
				const { placements, stamps } = planOfficeFloor(inside, k);
				floors++;
				const area = floorArea(floor.outline);
				const t = placements.reduce((n, p) => n + drawnTriangles(p.item, area), 0);
				if (t > FLOOR_TRIANGLES + 12_000) heavy.push(`${id}/${k}: ${t}`);
				const sections = stamps.filter((s) => !s.wall);
				sections.forEach((a, i) => {
					if (!site.fits(a.f, null, 0.55)) stuck.push(`${id}/${k} ${a.group}`);
					for (const b of sections.slice(i + 1))
						if (overlaps(a.f, b.f, AISLE - 0.01)) tight.push(`${id}/${k} ${a.group}~${b.group}`);
				});
			});
		}
		expect(floors).toBeGreaterThan(1000);
		expect(tight).toEqual([]);
		expect(stuck).toEqual([]);
		expect(heavy).toEqual([]);
	}, 120_000);
});
