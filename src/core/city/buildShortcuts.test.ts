// The shortcuts a city's build takes (#3113) answer as the plain forms they
// stand in for: each is held here to that form, so a faster city is the same city.
import { describe, expect, it } from 'vitest';
import { seeded } from '../breach/random';
import { overlapDepth, overlapsBy, standingBox } from '../world/placement';
import { obbDistance, obbOverlap } from './evacuation';
import { interiorFor, streetDoorsOf } from './interior';
import type { Way } from './layout';
import { macrossCity } from './levels';
import { locate, segments } from './ways';

const between = (rnd: () => number, lo: number, hi: number) => lo + rnd() * (hi - lo);

describe('the city build’s shortcuts (#3113)', () => {
	it('plans a building’s street doors once per layout, the doors its inside has', () => {
		const city = macrossCity(5);
		const again = macrossCity(5);
		let doors = 0;
		for (let id = 0; id < city.buildings.length; id += 9) {
			const got = streetDoorsOf(city, id);
			expect(streetDoorsOf(city, id)).toBe(got);
			expect(interiorFor(again, id).doors).toEqual(got);
			doors += got.length;
		}
		expect(doors).toBeGreaterThan(20);
		// A layout of its own keeps doors of its own.
		expect(streetDoorsOf(again, 0)).not.toBe(streetDoorsOf(city, 0));
	});

	it('overlapsBy is overlapDepth past the margin', () => {
		const rnd = seeded(3113);
		const some = () =>
			standingBox(
				between(rnd, -4, 4),
				between(rnd, -2, 2),
				between(rnd, -4, 4),
				between(rnd, 0.2, 4),
				between(rnd, 0.2, 3),
				between(rnd, 0.2, 4),
				between(rnd, 0, 6.3)
			);
		let met = 0;
		for (let i = 0; i < 4000; i++) {
			const a = some(),
				b = some();
			const want = overlapDepth(a, b) > 0.02;
			expect(overlapsBy(a, b, 0.02)).toBe(want);
			if (want) met++;
		}
		expect(met).toBeGreaterThan(200);
		expect(met).toBeLessThan(3800);
	});

	it('obbOverlap never calls two cars clear that a corner or a middle says meet', () => {
		const rnd = seeded(31);
		const car = () => ({
			x: between(rnd, -6, 6),
			z: between(rnd, -6, 6),
			hw: between(rnd, 0.5, 1.5),
			hd: between(rnd, 1, 4),
			yaw: between(rnd, 0, 6.3)
		});
		let met = 0;
		for (let i = 0; i < 4000; i++) {
			const a = car(),
				b = car();
			const points = [-1, 0, 1].flatMap((u) =>
				[-1, 0, 1].map((v) => [
					b.x + u * b.hw * Math.cos(b.yaw) + v * b.hd * Math.sin(b.yaw),
					b.z - u * b.hw * Math.sin(b.yaw) + v * b.hd * Math.cos(b.yaw)
				])
			);
			if (!points.some(([x, z]) => obbDistance(a, x!, z!) < 0.39)) continue;
			met++;
			expect(obbOverlap(a, b, 0.4)).toBe(true);
		}
		expect(met).toBeGreaterThan(200);
	});

	it('locate finds the nearest piece of a bent way, and says when a point is past its ends', () => {
		const way = {
			path: [
				{ x: 0, z: 0 },
				{ x: 50, z: 0 },
				{ x: 80, z: 30 },
				{ x: 80, z: 90 }
			]
		} as unknown as Way;
		const list = segments(way);
		for (let x = -31; x <= 121; x += 4)
			for (let z = -31; z <= 131; z += 4) {
				const got = locate(way, x, z)!;
				const off = list.map((s) => {
					const t = (x - s.ax) * s.ux + (z - s.az) * s.uz;
					const on = Math.max(0, Math.min(s.length, t));
					return Math.hypot(x - s.ax - s.ux * on, z - s.az - s.uz * on);
				});
				const s = got.segment;
				const t = (x - s.ax) * s.ux + (z - s.az) * s.uz;
				expect(got.across).toBeCloseTo((x - s.ax) * s.uz - (z - s.az) * s.ux, 9);
				expect(got.beyond).toBe((s === list[0] && t < 0) || (s === list.at(-1) && t > s.length));
				expect(off[list.indexOf(s)]).toBeCloseTo(Math.min(...off), 9);
			}
	});
});
