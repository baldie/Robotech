// What town.test.ts (a few seeds) and town.sweep.test.ts (many) share (#2889).
import { expect } from 'vitest';
import { streetDoorsOf } from '../city/interior';
import { SIDEWALK, type Rect } from '../city/layout';
import { EARTH_TOWN, TOWN, townLayout } from './town';

const apart = (a: Rect, b: Rect) => Math.max(a.x0 - b.x1, b.x0 - a.x1, a.z0 - b.z1, b.z0 - a.z1);

/** The town of `seed`: small, low, spread out, and every house open front and back. */
export function checkTown(seed: number): void {
	const t = townLayout(seed);
	expect(t.buildings.length, `seed ${seed}, houses`).toBe(TOWN.houses);
	for (const s of t.streets) expect(s.width).toBeLessThanOrEqual(8);
	const { ground } = EARTH_TOWN;
	t.buildings.forEach((b, i) => {
		const at = `seed ${seed}, house ${i}`;
		const top = Math.max(...b.parts.map((p) => p.y1));
		expect([4, 8, 12], at).toContain(top);
		// Well in from the ground's edge: open land all round.
		expect(Math.min(b.lot.x0 - ground.x0, ground.x1 - b.lot.x1), at).toBeGreaterThan(300);
		expect(Math.min(b.lot.z0 - ground.z0, ground.z1 - b.lot.z1), at).toBeGreaterThan(300);
		t.buildings.slice(i + 1).forEach((o, k) => {
			expect(apart(b.lot, o.lot), `${at} and ${i + 1 + k}`).toBeGreaterThanOrEqual(TOWN.gap);
		});
		for (const s of t.streets) {
			const half = s.width / 2 + SIDEWALK - 0.02;
			const road =
				s.axis === 'x'
					? { x0: s.from, x1: s.to, z0: s.at - half, z1: s.at + half }
					: { x0: s.at - half, x1: s.at + half, z0: s.from, z1: s.to };
			expect(apart(b.lot, road), `${at}, off the road`).toBeGreaterThanOrEqual(0);
		}
		const doors = streetDoorsOf(t, i);
		expect(
			doors.some((d) => !d.back),
			`${at}, a street door`
		).toBe(true);
		expect(doors.length, `${at}, a second way out`).toBeGreaterThanOrEqual(2);
	});
}
