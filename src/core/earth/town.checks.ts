// What town.test.ts (a few seeds) and town.sweep.test.ts (many) both hold a town to (#2889).
import { expect } from 'vitest';
import { streetDoorsOf } from '../city/interior';
import { SIDEWALK, streetPavedAt, type Rect } from '../city/layout';
import { downtownOf } from './homeBlocks';
import { RUIN_ROSTER } from './ruinBlocks';
import { isRuinId } from './ruinPlans';
import { EARTH_TOWN, TOWN, townLayout } from './town';

/** How far apart two rects stand on plan: negative where they overlap. */
export const apart = (a: Rect, b: Rect) =>
	Math.max(a.x0 - b.x1, b.x0 - a.x1, a.z0 - b.z1, b.z0 - a.z1);

/** The town of `seed`: small, low, spread out, off its own roads, houses open front and back, standing ruins further out. */
export function checkTown(seed: number): void {
	const t = townLayout(seed);
	const { ground } = EARTH_TOWN;
	const houses = t.buildings.filter((b) => !b.prefab || !isRuinId(b.prefab.id));
	const ruins = t.buildings.filter((b) => b.prefab && isRuinId(b.prefab.id));
	expect(houses.length, `seed ${seed}, houses`).toBe(TOWN.houses);
	expect(ruins.length, `seed ${seed}, standing ruins`).toBe(RUIN_ROSTER.length);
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
		const ruin = !!b.prefab && isRuinId(b.prefab.id);
		const at = `seed ${seed}, ${ruin ? b.prefab!.id : 'house'} ${i}`;
		// (Suburban homes, #2912, are under 13 m; downtown buildings reach 4–6 storeys, #3815; standing ruins include the 17.3 m water tower, #3405.)
		const tall = Math.max(...b.parts.map((p) => p.y1));
		if (ruin) expect(tall, `${at}, ruin height`).toBeLessThan(20);
		else if (b.prefab) expect(tall, `${at}, one or two storeys`).toBeLessThan(13);
		else expect([4, 8, 12, 16, 20, 24], `${at}, one to six storeys`).toContain(tall);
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
		if (ruin) return;
		const doors = streetDoorsOf(t, i);
		expect(doors.filter((d) => !d.back).length, `${at}, a street door`).toBeGreaterThan(0);
		expect(doors.length, `${at}, a second way out`).toBeGreaterThan(1);
	});

	// Taller downtown core near the center, stepping down to lower buildings toward the outskirts (#3815).
	const sides = t.streets.filter((s) => s.axis === 'z');
	const dt = downtownOf(sides);
	const inDowntown = (r: Rect) => r.x0 >= dt.x0 && r.x1 <= dt.x1 && r.z0 >= dt.z0 && r.z1 <= dt.z1;
	const dtHeights = houses
		.filter((b) => !b.prefab && inDowntown(b.lot))
		.map((b) => Math.max(...b.parts.map((p) => p.y1)));
	const outHeights = houses
		.filter((b) => !inDowntown(b.lot))
		.map((b) => Math.max(...b.parts.map((p) => p.y1)));
	expect(dtHeights.length, `seed ${seed}, downtown buildings`).toBeGreaterThanOrEqual(16);
	expect(Math.max(...dtHeights), `seed ${seed}, downtown skyline height`).toBeGreaterThanOrEqual(
		20
	);
	expect(Math.max(...outHeights), `seed ${seed}, outskirts lower than downtown`).toBeLessThan(
		Math.max(...dtHeights)
	);
	const avg = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
	expect(avg(dtHeights), `seed ${seed}, downtown taller on average`).toBeGreaterThan(
		avg(outHeights) * 1.4
	);

	// Connected paved downtown network and unpaved outskirts dirt roads (#3815).
	const [main] = t.streets;
	expect(streetPavedAt(main!, 0), `seed ${seed}, main street paved downtown`).toBe(true);
	expect(
		streetPavedAt(main!, main!.from + 10),
		`seed ${seed}, main street dirt west outskirts`
	).toBe(false);
	expect(streetPavedAt(main!, main!.to - 10), `seed ${seed}, main street dirt east outskirts`).toBe(
		false
	);
	const pavedCrossings = t.streets
		.filter((s) => s.axis === 'x')
		.flatMap((h) =>
			t.streets
				.filter((s) => s.axis === 'z')
				.filter(
					(v) =>
						v.at >= h.from &&
						v.at <= h.to &&
						h.at >= v.from &&
						h.at <= v.to &&
						streetPavedAt(h, v.at) &&
						streetPavedAt(v, h.at)
				)
		);
	expect(
		pavedCrossings.length,
		`seed ${seed}, paved downtown intersections`
	).toBeGreaterThanOrEqual(9);
	const dirtCrossings = t.streets
		.filter((s) => s.axis === 'x')
		.flatMap((h) =>
			t.streets
				.filter((s) => s.axis === 'z')
				.filter(
					(v) =>
						v.at >= h.from &&
						v.at <= h.to &&
						h.at >= v.from &&
						h.at <= v.to &&
						!streetPavedAt(h, v.at) &&
						!streetPavedAt(v, h.at)
				)
		);
	expect(dirtCrossings.length, `seed ${seed}, dirt outskirts intersections`).toBeGreaterThanOrEqual(
		12
	);
}
