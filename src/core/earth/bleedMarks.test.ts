// What the Invid bled (#3236), as marks in the bullet holes' pool.
import { describe, expect, it } from 'vitest';
import { box } from '../collision/proxy';
import { scorchSurfaces } from '../exhaust/scorch';
import {
	createHolePool,
	HOLE_LIFE,
	HOLE_STRIDE,
	liveHoles,
	MARK_KINDS,
	writeHoles
} from '../gun/holes';
import type { Bled } from './bleed';
import { GOO, layBleed, type Ground } from './bleedMarks';

/** A road at 0, and a pavement 0.15 up from x = 0 on, 40 m square. */
const surfaces = scorchSurfaces([
	box({ x: 0, y: -1, z: 0 }, { x: 200, y: 1, z: 200 }),
	box({ x: 20, y: 0, z: 0 }, { x: 20, y: 0.15, z: 20 })
]);
const paved: Ground = {
	top: (x, z) => (x > 0 && x < 40 && Math.abs(z) < 20 ? 0.15 : 0),
	land: () => 0
};
const slope = (rise: number): Ground => {
	const land = (x: number) => 50 + rise * x;
	return { top: land, land };
};
const lay = (bled: readonly Bled[], ground = paved) => {
	const pool = createHolePool(16);
	layBleed(pool, surfaces, ground, bled, 3);
	return pool;
};

describe('the marks of what the Invid bled (#3236)', () => {
	it('are one each, on the ground under it, bigger for a harder hit, and fade as the holes do', () => {
		const at = { x: -20, y: 1.6, z: 0 };
		const pool = lay([
			{ kind: 'splash', at, lost: 0.1 },
			{ kind: 'splash', at, lost: 4 },
			{ kind: 'drip', at },
			{ kind: 'pool', at }
		]);
		expect(pool.marks.map((m) => m.kind)).toEqual(['splash', 'splash', 'drip', 'pool']);
		// Over a car's roof, say: it runs down to the road.
		for (const m of pool.marks) expect(m.y).toBeCloseTo(0);
		for (const m of pool.marks) expect([m.ny, m.born]).toEqual([1, 3]);
		const [light, hard, drip, puddle] = pool.marks.map((m) => m.size);
		expect(hard).toBeGreaterThan(light! * 1.5);
		expect(drip).toBeLessThan(light!);
		expect(puddle).toBeGreaterThan(hard!);
		for (const m of pool.marks)
			expect(Math.hypot(m.x - at.x, m.z - at.z)).toBeLessThanOrEqual(GOO.splash.off[1]);
		expect(liveHoles(pool, 4)).toBe(4);
		expect(liveHoles(pool, 3 + HOLE_LIFE)).toBe(0);
		const out = new Float32Array(16 * HOLE_STRIDE);
		expect(writeHoles(pool, 4, out)).toBe(4);
		expect([0, 1, 2, 3].map((k) => MARK_KINDS[out[k * HOLE_STRIDE + 9]!])).toEqual(
			pool.marks.map((m) => m.kind)
		);
	});

	it('keep to the pavement they are on, and never hang out over the road', () => {
		const [m] = lay([{ kind: 'pool', at: { x: 0.5, y: 0.15, z: 0 } }]).marks;
		expect(m?.y).toBeCloseTo(0.15);
		expect(m!.x - m!.size).toBeGreaterThanOrEqual(-0.01);
	});

	it('lie along a dune, and not on the side of a heap', () => {
		const at = { x: 3, y: 50, z: 0 };
		const [m] = lay([{ kind: 'drip', at }], slope(0.2)).marks;
		expect(m?.nx).toBeCloseTo(-0.2 / Math.hypot(1, 0.2));
		expect(m!.y).toBeCloseTo(50 + 0.2 * m!.x);
		expect(lay([{ kind: 'drip', at }], slope(1.5)).marks).toEqual([]);
	});
});
