import { describe, expect, it } from 'vitest';
import { BRIDGE_DOOR, bridgeDoors, bridgeEnds, pickBridgeDoors } from './bridgeDoor';
import { STOREY } from './interior';
import type { Bridge, Building, CityLayout } from './layout';
import { macrossCity } from './levels';

const city = macrossCity(5);
const doors = bridgeDoors(city);

describe('bridge doors (#866)', () => {
	it('ships as standard, `?bridgedoors=off` the kill switch', () => {
		expect(pickBridgeDoors('')).toBe(true);
		expect(pickBridgeDoors('?bridgedoors=on')).toBe(true);
		expect(pickBridgeDoors('?bridgedoors=off')).toBe(false);
		expect(pickBridgeDoors('?seed=3&bridgedoors=0')).toBe(false);
	});

	it('puts a door at both ends of every bridge', () => {
		expect(city.bridges.length).toBeGreaterThan(3);
		city.bridges.forEach((b, i) => {
			const ends = doors.filter((d) => d.bridge === i);
			expect(ends.map((d) => d.at).sort((p, q) => p - q)).toEqual(
				b.axis === 'z' ? [b.z0, b.z1] : [b.x0, b.x1]
			);
			// Each faces out along the bridge, into it.
			for (const d of ends) expect(d.out).toBe(d.at === (b.axis === 'z' ? b.z0 : b.x0) ? 1 : -1);
		});
	});

	it('opens the bridge’s width, a storey tall, from its deck, under its own lintel', () => {
		for (const d of doors) {
			const b = city.bridges[d.bridge]!;
			const [a0, a1] = b.axis === 'z' ? [b.x0, b.x1] : [b.z0, b.z1];
			expect([d.a0, d.a1]).toEqual([a0, a1]);
			expect(d.y0).toBe(b.y);
			expect(d.top).toBeLessThanOrEqual(b.y + STOREY + 1e-9);
			expect(d.y1).toBeCloseTo(d.top - BRIDGE_DOOR.lintel, 9);
			expect(d.y1 - d.y0).toBeGreaterThanOrEqual(BRIDGE_DOOR.minOpening);
		}
	});

	it('lands each door on a wall that stands to its lintel, never over a roof', () => {
		for (const d of doors) {
			const b = city.bridges[d.bridge]!;
			const wall = wallAt(city, b, d.at);
			expect(wall, `bridge ${d.bridge} at ${d.at}`).not.toBeNull();
			expect(d.top).toBeLessThanOrEqual(wall!.y1);
		}
	});

	it('lines every bridge’s deck up with a storey of the buildings at both its ends', () => {
		for (const d of doors) {
			const b = city.bridges[d.bridge]!;
			const ground = buildingAt(city, b, d.at)!.parts[0]!.y0;
			const k = (b.y - ground) / STOREY;
			expect(
				Math.abs(k - Math.round(k)),
				`bridge ${d.bridge}: deck ${b.y}, ground ${ground}`
			).toBeLessThan(1e-9);
		}
	});

	it('draws none for a bridge with no wall at its end', () => {
		const lone: CityLayout = {
			...city,
			bridges: [{ axis: 'x', x0: 5000, x1: 5020, z0: 0, z1: 6, y: 20 }]
		};
		expect(bridgeDoors(lone)).toEqual([]);
	});

	it('finds the ends once per layout, the same ends (#1919)', () => {
		// Every building's interior asks; each ask scanned the whole city's parts.
		const ends = bridgeEnds(city);
		expect(bridgeEnds(city)).toBe(ends);
		expect(ends.length).toBeGreaterThanOrEqual(doors.length);
		expect(bridgeEnds(macrossCity(5))).toEqual(ends);
	});
});

function buildingAt(layout: CityLayout, b: Bridge, at: number): Building | undefined {
	return layout.buildings.find((x) => x.parts.some((p) => meets(b, at, p)));
}
function wallAt(layout: CityLayout, b: Bridge, at: number) {
	for (const x of layout.buildings) for (const p of x.parts) if (meets(b, at, p)) return p;
	return null;
}
function meets(b: Bridge, at: number, p: Building['parts'][number]): boolean {
	const [lo, hi] = b.axis === 'z' ? [p.z0, p.z1] : [p.x0, p.x1];
	const [c0, c1] = b.axis === 'z' ? [p.x0, p.x1] : [p.z0, p.z1];
	const [a0, a1] = b.axis === 'z' ? [b.x0, b.x1] : [b.z0, b.z1];
	return (
		(Math.abs(lo - at) < 0.01 || Math.abs(hi - at) < 0.01) &&
		c0 <= a0 &&
		c1 >= a1 &&
		p.y0 <= b.y &&
		p.y1 > b.y
	);
}
