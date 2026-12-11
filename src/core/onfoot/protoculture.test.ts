import { describe, expect, it } from 'vitest';
import { interiorFor } from '../city/interior';
import { cityLayout } from '../city/layout';
import { pickupsFor } from '../city/protoculture';
import { createProtoculture, REACH, type Collected } from './protoculture';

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

describe('protoculture collection', () => {
	it('fires once on reaching one, and it stays gone', () => {
		const p = createProtoculture(world);
		const events: Collected[] = [];
		p.on('collected', (e) => events.push(e));
		expect(p.step(first.x + REACH + 0.5, first.y, first.z)).toEqual([]);
		expect(p.step(first.x + 0.5, first.y, first.z).map((c) => c.id)).toEqual([first.id]);
		expect(events).toEqual([{ id: first.id, kind: first.kind }]);
		expect(p.step(first.x, first.y, first.z)).toEqual([]);
		expect(events).toHaveLength(1);
		expect(p.left(id).map((c) => c.id)).not.toContain(first.id);
		expect(p.in(id).map((c) => c.id)).toContain(first.id);
	});

	it('does not collect from another floor', () => {
		const p = createProtoculture(world);
		expect(p.step(first.x, first.y + 3.2, first.z)).toEqual([]);
	});

	it('remembers for the run and forgets on a new one', () => {
		const p = createProtoculture(world);
		p.step(first.x, first.y, first.z);
		expect(p.collected.has(first.id)).toBe(true);
		p.reset();
		expect(p.collected.size).toBe(0);
		expect(p.step(first.x, first.y, first.z)).toHaveLength(1);
	});
});

describe('protoculture taken from outside (#701, a Battloid reaching in)', () => {
	it('take collects it by id, fires once, and walking up later finds it gone', () => {
		const p = createProtoculture(world);
		const events: Collected[] = [];
		p.on('collected', (e) => events.push(e));
		expect(p.take(first.id)).toBe(true);
		expect(p.take(first.id)).toBe(false);
		expect(events).toEqual([{ id: first.id, kind: 'crystal' }]);
		expect(p.step(first.x, first.y, first.z)).toEqual([]);
		expect(p.left(id).map((c) => c.id)).not.toContain(first.id);
	});
});
