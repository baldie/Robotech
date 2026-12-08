import { describe, expect, it } from 'vitest';
import {
	AIRSPACE,
	CITY,
	cityLayout,
	BATTLOID_HEIGHT,
	GUARDIAN_HEIGHT,
	type CityLayout,
	type Rect
} from './layout';

const city = cityLayout(1);
const other = cityLayout(2);

const overlaps = (a: Rect, b: Rect, slack = 0) =>
	a.x0 < b.x1 - slack && b.x0 < a.x1 - slack && a.z0 < b.z1 - slack && b.z0 < a.z1 - slack;

function roadRects(layout: CityLayout): Rect[] {
	return layout.streets.map((s) =>
		s.axis === 'x'
			? { x0: s.from, x1: s.to, z0: s.at - s.width / 2, z1: s.at + s.width / 2 }
			: { x0: s.at - s.width / 2, x1: s.at + s.width / 2, z0: s.from, z1: s.to }
	);
}

function topOf(layout: CityLayout): number {
	let top = 0;
	for (const b of layout.buildings) for (const p of b.parts) top = Math.max(top, p.y1);
	for (const p of layout.props) top = Math.max(top, p.y + p.height);
	return top;
}

describe('cityLayout', () => {
	it('is the same city for the same seed, and a different one for another', () => {
		expect(cityLayout(1)).toEqual(city);
		expect(other.buildings.length).toBeGreaterThan(0);
		expect(other.buildings.map((b) => b.parts[0]!.y1)).not.toEqual(
			city.buildings.map((b) => b.parts[0]!.y1)
		);
	});

	it('lays a street grid both ways, with one boulevard down the middle', () => {
		const along = city.streets.filter((s) => s.axis === 'x');
		const across = city.streets.filter((s) => s.axis === 'z');
		expect(along.length).toBeGreaterThanOrEqual(6);
		expect(across.length).toBeGreaterThanOrEqual(10);
		const boulevards = city.streets.filter((s) => s.median > 0);
		expect(boulevards).toHaveLength(1);
		expect(boulevards[0]!.axis).toBe('x');
		expect(Math.abs(boulevards[0]!.at)).toBeLessThan(120);
	});

	it('makes every street wide enough for two Guardians to pass', () => {
		for (const s of city.streets)
			expect(s.width - s.median).toBeGreaterThanOrEqual(2 * GUARDIAN_HEIGHT);
	});

	it('keeps every building off the roads and inside the hold', () => {
		const roads = roadRects(city);
		for (const b of city.buildings) {
			for (const p of b.parts) {
				expect(roads.some((r) => overlaps(p, r, 0.01))).toBe(false);
				expect(p.x0).toBeGreaterThanOrEqual(CITY.x0);
				expect(p.x1).toBeLessThanOrEqual(CITY.x1 - CITY.esplanade);
				expect(p.z0).toBeGreaterThanOrEqual(CITY.z0);
				expect(p.z1).toBeLessThanOrEqual(CITY.z1);
				expect(p.y1).toBeGreaterThan(p.y0);
			}
		}
	});

	it('does not stand two buildings inside each other', () => {
		const foot = city.buildings.map((b) => b.lot);
		const clashes: string[] = [];
		for (let i = 0; i < foot.length; i++)
			for (let j = i + 1; j < foot.length; j++)
				if (overlaps(foot[i]!, foot[j]!, 0.01)) clashes.push(`${i}/${j}`);
		expect(clashes).toEqual([]);
	});

	it('stacks each building upward from the street, every part on the one below', () => {
		for (const b of city.buildings) {
			expect(b.parts[0]!.y0).toBe(0);
			for (let i = 1; i < b.parts.length; i++) {
				const below = b.parts[i - 1]!;
				const p = b.parts[i]!;
				expect(p.y0).toBeCloseTo(below.y1, 6);
				expect(p.x0).toBeGreaterThanOrEqual(below.x0 - 1e-6);
				expect(p.x1).toBeLessThanOrEqual(below.x1 + 1e-6);
				expect(p.z0).toBeGreaterThanOrEqual(below.z0 - 1e-6);
				expect(p.z1).toBeLessThanOrEqual(below.z1 + 1e-6);
			}
		}
	});

	it('builds a city, not a repeated block: several archetypes, heights and colours', () => {
		const kinds = new Set(city.buildings.map((b) => b.archetype));
		expect(kinds.size).toBeGreaterThanOrEqual(4);
		const heights = city.buildings.map((b) => b.parts.at(-1)!.y1);
		expect(Math.min(...heights)).toBeLessThan(25);
		expect(Math.max(...heights)).toBeGreaterThan(90);
		expect(new Set(city.buildings.map((b) => b.parts[0]!.color)).size).toBeGreaterThanOrEqual(6);
		expect(new Set(city.buildings.map((b) => b.roof)).size).toBeGreaterThanOrEqual(3);
		expect(city.buildings.length).toBeGreaterThan(250);
	});

	it('keeps ample airspace between the highest roof and the ceiling girders', () => {
		expect(CITY.ceiling - CITY.girderDepth - topOf(city)).toBeGreaterThanOrEqual(AIRSPACE);
		expect(CITY.ceiling - CITY.girderDepth - topOf(other)).toBeGreaterThanOrEqual(AIRSPACE);
		expect(AIRSPACE).toBeGreaterThanOrEqual(200);
	});

	it('dresses the streets and the roofs with props', () => {
		const count = (kind: string) => city.props.filter((p) => p.kind === kind).length;
		for (const kind of ['lamp', 'hydrant', 'crate', 'canister', 'tree', 'car', 'ac', 'tank'])
			expect(count(kind), kind).toBeGreaterThan(10);
		expect(count('skylight')).toBeGreaterThan(0);
		// Lamps stand on the sidewalk, never in a lane.
		const roads = roadRects(city);
		for (const p of city.props.filter((q) => q.kind === 'lamp' || q.kind === 'hydrant')) {
			const spot = { x0: p.x - 0.1, x1: p.x + 0.1, z0: p.z - 0.1, z1: p.z + 0.1 };
			expect(roads.some((r) => overlaps(spot, r))).toBe(false);
		}
	});

	it('stands roof props on a roof', () => {
		for (const p of city.props.filter((q) => q.kind === 'ac' || q.kind === 'tank')) {
			const under = city.buildings.find((b) => {
				const top = b.parts.at(-1)!;
				return p.x >= top.x0 && p.x <= top.x1 && p.z >= top.z0 && p.z <= top.z1;
			});
			expect(under).toBeDefined();
			expect(p.y).toBeCloseTo(under!.parts.at(-1)!.y1, 6);
		}
	});

	it('spans some streets with raised walkways, high enough for a Guardian beneath', () => {
		expect(city.bridges.length).toBeGreaterThanOrEqual(4);
		for (const b of city.bridges) expect(b.y).toBeGreaterThan(GUARDIAN_HEIGHT + BATTLOID_HEIGHT);
	});

	it('hangs shop signs, one of them the White Dragon', () => {
		expect(city.signs.length).toBeGreaterThan(40);
		expect(city.signs.filter((s) => s.label === 'WHITE DRAGON')).toHaveLength(1);
	});

	it('puts the window wall on the far end, beyond an open esplanade', () => {
		expect(city.windowWall.x).toBe(CITY.x1);
		expect(city.windowWall.columns.length).toBeGreaterThan(5);
		expect(city.windowWall.sill).toBeLessThan(40);
		for (const b of city.buildings)
			for (const p of b.parts) expect(p.x1).toBeLessThan(CITY.x1 - 60);
	});
});
