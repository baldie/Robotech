import { describe, expect, it } from 'vitest';
import { ceilingBreach } from './ceiling';
import { offFlat, offFlatAll, offFlatIn, raidHoles } from './flat.checks';
import { raidHall, WALL_BREACH, wallBreach } from './wall';
import { wallFlats } from '../city/hull';
import { CITY, cityLayout, type CityLayout } from '../city/layout';
import { RAID } from '../waves/raid';

const RUNS = Array.from({ length: 12 }, (_, i) => i + 1);

/** The city with its boulevard moved to `at`: the doors and the ceiling's hole follow it toward a corner. */
const boulevardAt = (layout: CityLayout, at: number): CityLayout => ({
	...layout,
	streets: layout.streets.map((s) => (s.median > 0 ? { ...s, at } : s))
});

describe('every breach opens on flat hull, away from its curves (#1177)', () => {
	// 12 and 20 round a corner less, for the highway (#243).
	for (const city of [1, 7, 12, 20])
		it(`city ${city}: the doors, the ceiling's hole and every wave's hole`, () =>
			expect(offFlatIn(city, RUNS)).toEqual([]));

	it('the check sees a hole on a curve: the plain walls, the hull ignored, put some there', () => {
		const layout = cityLayout(7);
		const doors = wallBreach(layout);
		const plain = { x0: CITY.x0, x1: CITY.x1, z0: CITY.z0, z1: CITY.z1, ceiling: CITY.ceiling };
		const bad = RUNS.flatMap((seed) =>
			raidHoles(plain, doors, seed)
				.map((b) => offFlat(layout.hull, b, RAID.margin))
				.filter((why) => why !== null)
		);
		expect(bad.length).toBeGreaterThan(0);
	});

	it('the doors and the ceiling hole step off a corner the boulevard runs toward', () => {
		const base = cityLayout(7);
		for (const at of [CITY.z0 + 60, CITY.z1 - 60]) {
			const layout = boulevardAt(base, at);
			expect(offFlatAll(layout, [1])).toEqual([]);
			// Still as near the boulevard as the flat allows.
			const doors = wallBreach(layout);
			const [from, to] = wallFlats(layout.hull).end[0]!;
			const edge =
				at < 0
					? from + WALL_BREACH.margin + WALL_BREACH.half.z
					: to - WALL_BREACH.margin - WALL_BREACH.half.z;
			expect(doors.hole.z).toBeCloseTo(edge, 6);
			const hole = ceilingBreach(layout);
			expect(Math.abs(hole.hole.z)).toBeLessThan(Math.abs(at));
		}
	});

	it('holds with straight walls too (?hulledge=off): only the hold corners to keep off', () => {
		const layout = cityLayout(7, { hull: false });
		expect(wallFlats(layout.hull)).toEqual({
			end: [[CITY.z0, CITY.z1]],
			south: [[CITY.x0, CITY.x1]],
			north: [[CITY.x0, CITY.x1]]
		});
		expect(offFlatAll(layout, RUNS)).toEqual([]);
	});

	it('the hall the raids are given carries the flat stretches, and none is on a bulge plateau', () => {
		const layout = cityLayout(7);
		const hall = raidHall(layout);
		expect(hall.flats).toEqual(wallFlats(layout.hull));
		for (const b of layout.hull!.bulges) {
			const spans = hall.flats![b.wall];
			for (const [a, c] of spans)
				expect(c <= b.x - b.top - b.ramp + 1e-9 || a >= b.x + b.top + b.ramp - 1e-9).toBe(true);
		}
	});
});
