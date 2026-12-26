// What flowers.test.ts (a few seeds) and flowers.sweep.test.ts (many) both hold the patches to (#3227).
import { expect } from 'vitest';
import { groundTop } from '../city/ground';
import { SIDEWALK } from '../city/layout';
import { reachOf } from '../collision/reach';
import { LAYER } from '../world/layers';
import { fallenBox } from '../worldStep';
import { atFlowers, FLOWERS, PATCH, patchBoxes } from './flowers';
import { garageApron, garagePlan, toRect, within } from './garage';
import { openGround } from './openGround';
import { apart, townOf } from './scout.checks';
import { truckApron, truckPlan } from './trucks';

/** The patches of `seed`'s town: three, spread out, clear of all that stands or could fall, in nobody's way and in reach. */
export function checkFlowers(seed: number): void {
	const { sim } = townOf(seed);
	const { layout } = sim;
	const patches = layout.flowers ?? [];
	expect(
		patches.map((p) => p.kind),
		`seed ${seed}, patches`
	).toEqual(['street', 'yard', 'ruins']);
	const boxes = sim.world.boxes;
	const solid = LAYER.BUILDING | LAYER.STRUCTURE | LAYER.CAR | LAYER.POST | LAYER.DRESSING;
	const start = sim.spawn.position;
	patches.forEach((p, k) => {
		const at = `seed ${seed}, the ${p.kind} patch`;
		const own = new Set(patchBoxes(p).map((b) => JSON.stringify(b)));
		const inIt = boxes.filter(({ box: b, layers }) => {
			const r = reachOf(b);
			return (
				layers & solid &&
				r.x < 100 &&
				r.z < 100 &&
				Math.abs(b.center.x - p.x) < r.x + PATCH.spread &&
				Math.abs(b.center.z - p.z) < r.z + PATCH.spread
			);
		});
		// Its own stalks are all that stands there, on flat ground.
		expect(inIt.length, `${at}, what stands in it`).toBe(own.size);
		for (const { box: b } of inIt) expect(own.has(JSON.stringify(b)), at).toBe(true);
		for (const s of [{ x: 0, z: 0 }, ...p.stalks])
			expect(groundTop(layout, p.x + s.x, p.z + s.z), `${at}, the ground`).toBeCloseTo(0, 6);
		// No house comes down on it, and no door opens onto it.
		layout.buildings.forEach((_, id) => {
			expect(within(fallenBox(layout, id)!, p.x, p.z, PATCH.spread), `${at}, under ${id}`).toBe(
				false
			);
			// Its doors are in its walls.
			expect(toRect(layout.buildings[id]!.lot, p.x, p.z), `${at}, by ${id}`).toBeGreaterThan(6);
		});
		for (const g of layout.garages ?? [])
			for (const r of [garagePlan(g), garageApron(g)])
				expect(toRect(r, p.x, p.z), `${at}, by a garage`).toBeGreaterThan(8);
		for (const t of layout.trucks ?? [])
			for (const r of [truckPlan(t), truckApron(t)])
				expect(toRect(r, p.x, p.z), `${at}, by a truck`).toBeGreaterThan(8);
		expect(apart(p, start), `${at}, from the start`).toBeGreaterThanOrEqual(PATCH.start);
		for (const [j, o] of patches.entries())
			if (j > k) {
				expect(apart(p, o), `${at} and the ${o.kind}`).toBeGreaterThan(60);
				// From either, the other's end of town and all round it feels it tear.
				expect(apart(p, o), at).toBeLessThan(FLOWERS.reach);
			}
		// Every road is open: more than half of the one it stands in, and all of any other.
		for (const s of layout.streets) {
			const [along, across] = s.axis === 'x' ? [p.x, p.z] : [p.z, p.x];
			if (along < s.from - 5 || along > s.to + 5) continue;
			const off = Math.abs(across - s.at);
			if (off >= s.width / 2 + SIDEWALK) continue;
			expect([p.kind, s], `${at}, in a road`).toEqual(['street', layout.streets[0]]);
			const edges = p.stalks.map((k2) => Math.abs(across - s.at + (s.axis === 'x' ? k2.z : k2.x)));
			expect(Math.min(...edges) - PATCH.half, `${at}, over the middle`).toBeGreaterThan(0.8);
		}
	});
	// The first is on the way down the main street, met early.
	expect(apart(patches[0]!, start), `seed ${seed}, the first`).toBeLessThan(220);
	// Whatever has come down, one can walk up to each, and a wave can get past.
	const all = layout.buildings.map((_, id) => id);
	for (const fallen of [[], all]) {
		const ground = openGround(layout, boxes, fallen);
		for (const p of patches) {
			const end = ground.way(start, p).at(-1) ?? start;
			expect(apart(end, p), `seed ${seed}, to the ${p.kind}`).toBeLessThan(4.5);
			expect(atFlowers(patches, end.x, end.z, 3)).toBe(true);
		}
		const [main] = layout.streets;
		const ends = [main!.from, main!.to].map((x) => ({ x, z: main!.at }));
		const through = ground.way(ends[0]!, ends[1]!).at(-1)!;
		expect(apart(through, ends[1]!), `seed ${seed}, down the main street`).toBeLessThan(0.1);
	}
}
