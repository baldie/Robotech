import { describe, expect, it } from 'vitest';
import { interiorFor } from '../city/interior';
import { cityLayout } from '../city/layout';
import { pickupsFor } from '../city/protoculture';
import { createProtoculture, REACH } from './protoculture';

const city = cityLayout(1);
const world = {
	at: (x: number, z: number) =>
		city.buildings.flatMap((b, i) =>
			x >= b.lot.x0 && x <= b.lot.x1 && z >= b.lot.z0 && z <= b.lot.z1 ? [i] : []
		),
	interior: (id: number) => interiorFor(city, id),
	layout: city
};
const id = city.buildings.findIndex((_, i) => pickupsFor(city, interiorFor(city, i)).length > 0);
const first = pickupsFor(city, interiorFor(city, id))[0]!;

describe('protoculture placement (#2425: what is taken is the run’s)', () => {
	it('within finds a doll in reach on its floor, and none farther or a floor off', () => {
		const p = createProtoculture(world);
		expect(p.within(first.x + REACH + 0.5, first.y, first.z)).toEqual([]);
		expect(p.within(first.x + 0.5, first.y, first.z).map((c) => c.id)).toEqual([first.id]);
		expect(p.within(first.x, first.y + 3.2, first.z)).toEqual([]);
		// Placement only: found again, however often it is asked.
		expect(p.within(first.x, first.y, first.z).map((c) => c.id)).toEqual([first.id]);
		expect(p.kindOf(first.id)).toBe(first.kind);
	});

	it('mirrors the run’s picks for the views, and forgets them on a new run', () => {
		const p = createProtoculture(world);
		p.mirror([first.id]);
		expect(p.collected.has(first.id)).toBe(true);
		expect(p.left(id).map((c) => c.id)).not.toContain(first.id);
		expect(p.in(id).map((c) => c.id)).toContain(first.id);
		p.mirror([]);
		expect(p.collected.size).toBe(0);
		p.mirror([first.id]);
		p.reset();
		expect(p.collected.size).toBe(0);
	});
});
