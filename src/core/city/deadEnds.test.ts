import { describe, expect, it } from 'vitest';
import { deadEndChecks, waysOut, walkGraph } from './deadEnds.checks';
import { interiorFor, streetDoorsOf } from './interior';
import { macrossCity } from './levels';
import { cityLayout, withDeadEnds } from './layout';

// No dead-end buildings on foot (#1065): the walkable graph over every
// building of one city, and every eighth building's whole inside. Every
// building of several cities is in deadEnds.sweep.test.ts (#472).
const city = macrossCity(3, { hull: true });

describe('no dead ends, city 3', () => {
	deadEndChecks({ city, inside: city.buildings.map((_, id) => id).filter((id) => id % 8 === 0) });
});

describe('the doors that make it', () => {
	const plain = cityLayout(1);

	it('back doors are plain street doors on walls that front no street', () => {
		const backs = plain.buildings.flatMap((_, id) =>
			streetDoorsOf(plain, id).filter((d) => d.back)
		);
		expect(backs.length).toBeGreaterThan(50);
		for (const d of backs) {
			expect(d.street).toBe(true);
			expect(d.shop).toBe(false);
			expect(d.onto).toBeUndefined();
		}
	});

	it('a party doorway is one opening in both walls, facing each other', () => {
		const pairs = plain.buildings.flatMap((_, id) =>
			streetDoorsOf(plain, id)
				.filter((d) => d.party !== undefined)
				.map((d) => ({ id, d }))
		);
		expect(pairs.length).toBeGreaterThan(0);
		for (const { id, d } of pairs) {
			const twin = streetDoorsOf(plain, d.party!).find((e) => e.party === id);
			expect(twin, `building ${id} into ${d.party}`).toBeDefined();
			expect(twin!.out[0]).toBeCloseTo(-d.out[0]);
			expect(twin!.out[1]).toBeCloseTo(-d.out[1]);
			expect(Math.hypot(twin!.a[0] - d.b[0], twin!.a[1] - d.b[1])).toBeLessThan(0.01);
			expect(twin!.y0).toBeCloseTo(d.y0);
		}
	});

	it('leaves the city and the rest of each inside where they were', () => {
		// Its own stream: the plans upstairs are those of the street doors alone.
		const off = withDeadEnds(plain);
		for (const id of [0, 40, 120, 333]) {
			const a = interiorFor(plain, id),
				b = interiorFor(off, id);
			expect(a.floors.map((f) => f.plan)).toEqual(b.floors.map((f) => f.plan));
			expect(a.floors.slice(1).map((f) => f.walls)).toEqual(b.floors.slice(1).map((f) => f.walls));
			expect(a.doors.filter((d) => !d.back && d.party === undefined)).toEqual(b.doors);
		}
	});

	it('?deadends=on (withDeadEnds) brings back street doors only, and their dead ends', () => {
		const off = withDeadEnds(plain);
		for (let id = 0; id < plain.buildings.length; id += 5)
			expect(streetDoorsOf(off, id).some((d) => d.back || d.party !== undefined)).toBe(false);
		const g = walkGraph(off);
		expect(g.enterable.filter((id) => waysOut(g, id) < 2).length).toBeGreaterThan(0);
	});
});
