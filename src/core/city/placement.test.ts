import { describe, expect, it } from 'vitest';
import { seeded } from '../breach/random';
import { gap, point, spread } from './placement';

/** A field of 10 m squares on a 12 m pitch: neighbours 2 m apart. */
const squares = Array.from({ length: 400 }, (_, n) => {
	const x = (n % 20) * 12,
		z = Math.floor(n / 20) * 12;
	return { id: n, area: { x0: x, x1: x + 10, z0: z, z1: z + 10 } };
});
const area = (s: (typeof squares)[number]) => s.area;

describe('gap', () => {
	it('is the clear ground between two footprints, and 0 when they touch', () => {
		expect(gap(squares[0]!.area, squares[1]!.area)).toBeCloseTo(2);
		expect(gap(squares[0]!.area, squares[21]!.area)).toBeCloseTo(Math.hypot(2, 2));
		expect(gap(squares[0]!.area, { x0: 5, x1: 20, z0: 5, z1: 20 })).toBe(0);
		expect(gap(point(0, 0), point(3, 4))).toBeCloseTo(5);
	});
});

describe('spread (#439)', () => {
	it('keeps every two picks the spacing apart, on many seeds', () => {
		for (let seed = 1; seed <= 50; seed++) {
			const picks = spread(squares, area, seeded(seed), { spacing: 30 });
			expect(picks.length).toBeGreaterThan(10);
			for (let a = 0; a < picks.length; a++)
				for (let b = a + 1; b < picks.length; b++)
					expect(gap(picks[a]!.area, picks[b]!.area)).toBeGreaterThanOrEqual(30);
		}
	});

	it('leaves no room for another: every square left out is within the spacing of a pick', () => {
		const picks = spread(squares, area, seeded(7), { spacing: 30 });
		for (const s of squares) expect(picks.some((p) => gap(p.area, s.area) < 30)).toBe(true);
	});

	it('is the same for the same seed, and differs between seeds', () => {
		const ids = (seed: number) =>
			spread(squares, area, seeded(seed), { spacing: 20 }).map((s) => s.id);
		expect(ids(3)).toEqual(ids(3));
		expect(ids(3)).not.toEqual(ids(4));
	});

	it('stops at max, and stays clear of the places it is told to', () => {
		expect(spread(squares, area, seeded(1), { spacing: 20, max: 5 })).toHaveLength(5);
		const landing = point(120, 120);
		const picks = spread(squares, area, seeded(1), {
			spacing: 20,
			keepFrom: [{ area: landing, distance: 60 }]
		});
		expect(picks.length).toBeGreaterThan(0);
		for (const p of picks) expect(gap(p.area, landing)).toBeGreaterThanOrEqual(60);
	});

	it('returns the picks in the candidates’ order', () => {
		const ids = spread(squares, area, seeded(9), { spacing: 15 }).map((s) => s.id);
		expect(ids).toEqual([...ids].sort((a, b) => a - b));
	});
});
