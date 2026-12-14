import { describe, expect, it } from 'vitest';
import { CITY, WINDOW_DEPTH } from '../city/layout';
import { clamp, type Vec3 } from '../math';
import { seeded } from '../breach/random';
import { boxBounds, OPEN_BOUNDS } from './bounds';
import { CITY_BOUNDS } from './city';

/**
 * The hold's bounds as core/city/biome wrote them twice before #971 S1: the
 * collider's `clear` (no slab can touch it) and `contain`'s clamp (#295).
 * CITY_BOUNDS must answer exactly as they did.
 */
const { x0, x1, z0, z1, ceiling, girderDepth } = CITY;
const oldClear = (p: Vec3, r: number) =>
	p.x > x0 + r &&
	p.x < x1 - WINDOW_DEPTH - r &&
	p.z > z0 + r &&
	p.z < z1 - r &&
	p.y > r &&
	p.y < ceiling - girderDepth - r;
const oldContain = (p: Vec3, r: Vec3): Vec3 => ({
	x: clamp(p.x, x0 + r.x, x1 - WINDOW_DEPTH - r.x),
	y: clamp(p.y, r.y, ceiling - girderDepth - r.y),
	z: clamp(p.z, z0 + r.z, z1 - r.z)
});

describe('CITY_BOUNDS', () => {
	const rnd = seeded(971);
	const points = Array.from({ length: 400 }, () => ({
		x: x0 - 100 + rnd() * (x1 - x0 + 200),
		y: -50 + rnd() * (ceiling + 100),
		z: z0 - 100 + rnd() * (z1 - z0 + 200)
	}));

	it('is inside exactly where the old clear test was', () => {
		for (const p of points)
			for (const r of [0, 3.5, 8]) expect(CITY_BOUNDS.inside(p, r)).toBe(oldClear(p, r));
	});

	it('clamps exactly as the old contain did, by a radius or a shape', () => {
		for (const p of points)
			for (const r of [
				{ x: 7, y: 7, z: 7 },
				{ x: 9, y: 2.5, z: 6 }
			]) {
				expect(CITY_BOUNDS.clamp(p, r)).toEqual(oldContain(p, r));
				expect(CITY_BOUNDS.clamp(p, r.x === r.y ? r.x : r)).toEqual(oldContain(p, r));
			}
	});

	it('returns the point itself when it is already inside', () => {
		const p = { x: (x0 + x1) / 2, y: 40, z: (z0 + z1) / 2 };
		expect(CITY_BOUNDS.clamp(p, 7)).toBe(p);
	});

	it('has the street for a floor and the girders’ underside for a ceiling', () => {
		expect(CITY_BOUNDS.floorAt(0, 0)).toBe(0);
		expect(CITY_BOUNDS.ceilingAt(0, 0)).toBe(ceiling - girderDepth);
	});
});

describe('castSegment', () => {
	const b = boxBounds({ x: 0, y: 0, z: 0 }, { x: 100, y: 50, z: 100 });

	it('keeps the whole of a segment that stays inside', () => {
		expect(b.castSegment({ x: 10, y: 10, z: 10 }, { x: 90, y: 40, z: 90 }, 1)).toBe(1);
	});

	it('stops a segment where it comes within the margin of a wall', () => {
		expect(b.castSegment({ x: 50, y: 10, z: 50 }, { x: 150, y: 10, z: 50 }, 5)).toBeCloseTo(0.45);
		expect(b.castSegment({ x: 50, y: 25, z: 50 }, { x: 50, y: -25, z: 50 }, 5)).toBeCloseTo(0.4);
	});

	it('takes the first wall of several', () => {
		const t = b.castSegment({ x: 50, y: 25, z: 50 }, { x: 150, y: 125, z: 50 }, 0);
		expect(t).toBeCloseTo(0.25);
	});

	it('gives nothing from a point already outside', () => {
		expect(b.castSegment({ x: -1, y: 10, z: 10 }, { x: 50, y: 10, z: 10 }, 0)).toBe(0);
	});
});

describe('OPEN_BOUNDS', () => {
	it('holds everything and moves nothing', () => {
		const p = { x: 1e6, y: -1e6, z: 3 };
		expect(OPEN_BOUNDS.inside(p, 10)).toBe(true);
		expect(OPEN_BOUNDS.clamp(p, 10)).toBe(p);
		expect(OPEN_BOUNDS.castSegment(p, { x: 0, y: 0, z: 0 }, 5)).toBe(1);
	});
});
