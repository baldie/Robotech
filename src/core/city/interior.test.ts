import { describe, expect, it } from 'vitest';
import { roomAir } from './bunker';
import { createInteriors, interiorFor, interiorViewpoint, pickInteriorView } from './interior';
import { withDepots } from '../depot/depots';
import { interiorChecks, sampleIds } from './interior.checks';
import { cityLayout } from './layout';

const city = cityLayout(1);

describe('interiorFor', () => {
	it('is the same interior for the same city and building, and leaves the city alone', () => {
		expect(interiorFor(cityLayout(1), 5)).toEqual(interiorFor(city, 5));
		// Interiors draw from their own stream: the exteriors do not move.
		expect(cityLayout(1)).toEqual(city);
	});

	it('gives a corner lobby with 5.35 m flats a street door (seed 16, building 308)', () => {
		// A door with 1.5 m of wall each side needs 5.4 m: a tighter side still takes one.
		const inside = interiorFor(cityLayout(16), 308);
		expect(inside.doors.length).toBeGreaterThan(0);
		expect(inside.doors.every((d) => d.street)).toBe(true);
	});

	it('costs nothing until asked: the cache builds a building once, on demand, and keeps only a few', () => {
		const cache = createInteriors(city, 3);
		expect(cache.built).toBe(0);
		const a = cache.interiorFor(3);
		expect(cache.interiorFor(3)).toBe(a);
		expect(cache.built).toBe(1);
		for (const id of [4, 5, 6, 7]) cache.interiorFor(id);
		expect(cache.size).toBe(3);
		// 3 was the least recently used: gone, and rebuilt the same.
		const again = cache.interiorFor(3);
		expect(again).not.toBe(a);
		expect(again).toEqual(a);
		expect(cache.built).toBe(6);
		expect(() => cache.interiorFor(-1)).toThrow();
	});
});

// Every eighth building of city 1: all four shapes, some forty cut-corner and
// ten round towers among them. Every building is in interior.sweep.test.ts,
// which `npm run ci` and CI run, not ci:fast (#472).
describe('interiorFor, a sample of the city', () => {
	interiorChecks({
		city,
		ids: sampleIds(city),
		other: cityLayout(2),
		squareFloors: (id) => id % 40 === 0,
		minProbes: 2_000
	});
});

describe('pickInteriorView', () => {
	it('reads ?interior=<id> and ?floor=, and ?at=inside picks a shop building near the boulevard', () => {
		expect(pickInteriorView('', city)).toBeNull();
		expect(pickInteriorView('?interior=7', city)).toEqual({ building: 7, floor: 0, aim: 'door' });
		expect(pickInteriorView('?interior=7&floor=3', city)).toEqual({
			building: 7,
			floor: 3,
			aim: 'core'
		});
		expect(pickInteriorView('?interior=7&floor=3&aim=stair', city)!.aim).toBe('stair');
		expect(pickInteriorView('?interior=99999', city)).toBeNull();
		const auto = pickInteriorView('?at=inside', city);
		expect(auto).not.toBeNull();
		const inside = interiorFor(city, auto!.building);
		expect(inside.floors.length).toBeGreaterThanOrEqual(6);
	});

	it('?at=bunkerstair stands the eye in the first bunker room, looking up at the side of its well (#1306)', () => {
		expect(pickInteriorView('?at=bunkerstair', city)).toBeNull();
		const depots = withDepots(cityLayout(1));
		const pick = pickInteriorView('?at=bunkerstair', depots)!;
		const b = depots.buildings[pick.building]!.bunker!;
		expect(pick).toMatchObject({ floor: 1, aim: 'lip' });
		const v = interiorViewpoint(interiorFor(depots, pick.building), 1, 'lip', depots);
		const air = roomAir(b);
		const inAir = (p: { x: number; z: number }) =>
			p.x >= air.x0 - 1e-6 && p.x <= air.x1 + 1e-6 && p.z >= air.z0 - 1e-6 && p.z <= air.z1 + 1e-6;
		expect(inAir(v.eye)).toBe(true);
		expect(v.eye.y).toBeCloseTo(b.deep + 1.65);
		// The target on the well's side, at the street's level just over the room's ceiling.
		expect(inAir(v.target)).toBe(true);
		const p = b.pit;
		const onSide =
			Math.min(Math.abs(v.target.x - p.x0), Math.abs(v.target.x - p.x1)) < 1e-6 ||
			Math.min(Math.abs(v.target.z - p.z0), Math.abs(v.target.z - p.z1)) < 1e-6;
		expect(onSide).toBe(true);
		expect(v.target.y).toBeCloseTo(b.ground + 0.15);
	});
});
