import { describe, expect, it } from 'vitest';
import { createFarDoorPlan, FAR_DOORS, farDoorIndices, type FarDoor } from './farDoors';
import { farDoorChecks } from './farDoors.checks';
import type { StreetDoor } from './interior';
import { macrossCity } from './levels';
import type { CityLayout } from './layout';
import { pickFarDoors } from './pick';
import { leafQuads, SHUTTER_PROUD, SHUTTERS } from './shutters';

const city = macrossCity(5);

describe('every building’s street doors from afar (#923)', () => {
	farDoorChecks({
		cases: [{ city, ids: city.buildings.map((_, id) => id).filter((id) => id % 37 === 0) }]
	});

	it('plans a slice a frame, nearest building first, at least one building however short the budget', () => {
		const calls: number[] = [];
		const door = (id: number): StreetDoor => ({
			a: [id, 0],
			b: [id + 2.4, 0],
			out: [0, 1],
			y0: 0,
			y1: 2.7,
			shop: false,
			street: true
		});
		const fake = {
			buildings: [0, 1, 2, 3].map((i) => ({
				lot: { x0: i * 100, x1: i * 100 + 50, z0: 0, z1: 50 }
			}))
		} as unknown as CityLayout;
		const plan = createFarDoorPlan(fake, (_, id) => (calls.push(id), [door(id)]));
		// A clock that has always run out: one building a step.
		let t = 0;
		const late = () => (t += 100);
		expect(plan.step(320, 10, 1, late).map((d) => d.id)).toEqual([3]);
		expect(plan.step(320, 10, 1, late).map((d) => d.id)).toEqual([2]);
		// From the other end, the nearest of the rest.
		expect(plan.step(-50, 10, 1, late).map((d) => d.id)).toEqual([0]);
		expect(plan.pending).toBe(1);
		// A clock that never moves: everything left in one step.
		expect(plan.step(0, 0, 1, () => 0).map((d) => d.id)).toEqual([1]);
		expect(plan.pending).toBe(0);
		expect(plan.step(0, 0, 1)).toEqual([]);
		expect(calls).toEqual([3, 2, 0, 1]);
	});

	it('draws a door as the near shutter does: its two shut leaves, in its doorway, the same face', () => {
		const door: StreetDoor = {
			a: [10, 4],
			b: [12.4, 4],
			out: [0, 1],
			y0: 0,
			y1: 2.7,
			shop: false,
			street: true
		};
		const [p, q] = leafQuads(door, 0);
		// Shut: the a leaf from a to the seam, the b leaf from the seam to b, proud of the wall.
		expect(p.positions).toEqual([
			10,
			0,
			4 + SHUTTER_PROUD,
			11.2,
			0,
			4 + SHUTTER_PROUD,
			11.2,
			2.7,
			4 + SHUTTER_PROUD,
			10,
			2.7,
			4 + SHUTTER_PROUD
		]);
		expect(q.positions.slice(0, 3)).toEqual([11.2, 0, 4 + SHUTTER_PROUD]);
		expect(p.uvs).toEqual([0, 0, 1, 0, 1, 1, 0, 1]);
		expect(q.uvs).toEqual([1, 0, 0, 0, 0, 1, 1, 1]);
		expect(FAR_DOORS.triangles).toBe(SHUTTERS.triangles);
	});

	it('leaves out the doors it is told to, keeping the buffer’s length', () => {
		const door = { key: 'k', door: {} as StreetDoor };
		const doors: FarDoor[] = [
			{ ...door, id: 1, key: 'a' },
			{ ...door, id: 2, key: 'b' },
			{ ...door, id: 3, key: 'c' }
		];
		const all = farDoorIndices(doors, () => false);
		expect(all.length).toBe(36);
		expect([...all.slice(12, 24)]).toEqual([8, 9, 10, 8, 10, 11, 12, 13, 14, 12, 14, 15]);
		const some = farDoorIndices(doors, (d) => d.key === 'b');
		expect(some.length).toBe(36);
		expect([...some.slice(12, 24)].every((i) => i === 0)).toBe(true);
		expect([...some.slice(24)]).toEqual([...all.slice(24)]);
	});

	it('ships standard; ?fardoors=off is the kill switch', () => {
		expect(pickFarDoors('')).toBe(true);
		expect(pickFarDoors('?fardoors=on')).toBe(true);
		expect(pickFarDoors('?fardoors=off')).toBe(false);
		expect(pickFarDoors('?fardoors=0')).toBe(false);
	});
});
