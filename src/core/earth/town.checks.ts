// What town.test.ts (a few seeds) and town.sweep.test.ts (many) both hold a town to (#2889).
import { expect } from 'vitest';
import { streetDoorsOf } from '../city/interior';
import { SIDEWALK, type Rect } from '../city/layout';
import { EARTH_TOWN, TOWN, townLayout } from './town';

/** How far apart two rects stand on plan: negative where they overlap. */
export const apart = (a: Rect, b: Rect) =>
	Math.max(a.x0 - b.x1, b.x0 - a.x1, a.z0 - b.z1, b.z0 - a.z1);

/** The town of `seed`: small, low, spread out, off its own roads, and open front and back. */
export function checkTown(seed: number): void {
	const t = townLayout(seed);
	const { ground } = EARTH_TOWN;
	expect(t.buildings.length, `seed ${seed}, houses`).toBe(TOWN.houses);
	expect(t.streets.length, `seed ${seed}, a main street and side streets`).toBeGreaterThan(2);
	// For a bike and a person on foot: the city's narrowest is 26 m.
	for (const s of t.streets) expect(s.width, `seed ${seed}, street`).toBeLessThanOrEqual(8);
	const roads = t.streets.map((s): Rect => {
		const half = s.width / 2 + SIDEWALK - 0.02;
		return s.axis === 'x'
			? { x0: s.from, x1: s.to, z0: s.at - half, z1: s.at + half }
			: { x0: s.at - half, x1: s.at + half, z0: s.from, z1: s.to };
	});
	t.buildings.forEach((b, i) => {
		const at = `seed ${seed}, house ${i}`;
		// (The middle's homes, #2912, are the pack's own heights: a storey or two under a ridge.)
		const tall = Math.max(...b.parts.map((p) => p.y1));
		if (b.prefab) expect(tall, `${at}, one or two storeys`).toBeLessThan(13);
		else expect([4, 8, 12], `${at}, one to three storeys`).toContain(tall);
		// Open land all round the town.
		const inland = Math.min(
			b.lot.x0 - ground.x0,
			ground.x1 - b.lot.x1,
			b.lot.z0 - ground.z0,
			ground.z1 - b.lot.z1
		);
		expect(inland, `${at}, in from the edge`).toBeGreaterThan(300);
		for (const [k, o] of t.buildings.entries())
			if (k > i) expect(apart(b.lot, o.lot), `${at} and ${k}`).toBeGreaterThanOrEqual(TOWN.gap);
		for (const r of roads) expect(apart(b.lot, r), `${at}, off the road`).toBeGreaterThanOrEqual(0);
		const doors = streetDoorsOf(t, i);
		expect(doors.filter((d) => !d.back).length, `${at}, a street door`).toBeGreaterThan(0);
		expect(doors.length, `${at}, a second way out`).toBeGreaterThan(1);
	});
}
