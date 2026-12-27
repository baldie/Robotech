// Streets and sidewalks only (#810, #3314): a car driven at a laid-out park
// (#2274) stops at its lawns, and its diagonal paths between them stay open.
// One park of one city; parkLawn.sweep.test.ts drives at every street park of
// three (#3324).
import { beforeAll, describe, expect, it } from 'vitest';
import { parkPlan } from '../city/parkPlan';
import {
	type City,
	city,
	drive,
	drivenAtSides,
	drivenUpPaths,
	onLawn,
	streetParks
} from './parkLawn.checks';

describe('a car driven at a park (#3314)', () => {
	// One city for every case: a run changes only its own record.
	let c: City;
	beforeAll(() => {
		c = city(2);
	}, 60_000);

	it('city seed 2, one park: never stands on a lawn, from any side', () => {
		// All four sides are met at the lawn's edge.
		expect(drivenAtSides(c, streetParks(c.layout).slice(0, 1), [0.5])).toBe(4);
	}, 60_000);

	it('city seed 2: stops short of the lawn the ticket drove over', () => {
		const track = drive(c, -628.3, 29.3, -628.3, 39);
		expect(track.find((d) => onLawn(c.layout, d))?.z).toBeUndefined();
		expect(track.at(-1)!.z).toBeGreaterThan(33);
		expect(track.at(-1)!.z).toBeLessThan(39);
	}, 60_000);

	it('city seed 2, one park: runs up the diagonal paths as if no lawn were fenced', () => {
		// None of its four paths has a bin or a post on this side.
		expect(drivenUpPaths(c, streetParks(c.layout).slice(0, 1), [1])).toBe(4);
	}, 60_000);

	it('city seed 2: slides along a lawn’s slanted edge, met from its path at any angle', () => {
		const p = streetParks(c.layout)[0]!;
		const court = parkPlan(p, 'park')!.court!;
		const along = Math.atan2(court.x0 - p.x0, court.z0 - p.z0);
		for (const deg of [-60, -40, -20, 20, 40, 60]) {
			const x = p.x0 + Math.sin(along) * 6,
				z = p.z0 + Math.cos(along) * 6;
			const a = along + (deg * Math.PI) / 180;
			const track = drive(c, x, z, x + Math.sin(a), z + Math.cos(a), 3);
			const end = track.at(-1)!;
			expect(track.find((d) => onLawn(c.layout, d))?.x, `${deg} degrees`).toBeUndefined();
			expect(Math.hypot(end.vx, end.vz), `${deg} degrees`).toBeGreaterThan(5);
			expect(end.health, `${deg} degrees`).toBe(c.seated.drive!.health);
		}
	}, 60_000);
});
