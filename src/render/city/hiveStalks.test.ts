// The stalks round the hive (#4529): where they stand, and what they cost.
import { describe, expect, it } from 'vitest';
import { HIVE } from '../../core/earth/hive';
import { landTop } from '../../core/earth/land';
import { townLayout } from '../../core/earth/town';
import { STALK_LOOK, stalksOf, stalksShape } from './hiveStalks';

const towns = [2, 5, 13, 22].flatMap((seed) => {
	const layout = townLayout(seed, false, true, true, false, true);
	return layout.hive ? [{ ...layout, hive: layout.hive }] : [];
});

describe('the stalks round the hive (#4529)', () => {
	it('stand all round it on the crater, clear of the ways in and of the flowers', () => {
		expect(towns.length).toBeGreaterThan(1);
		for (const town of towns)
			for (const low of [false, true]) {
				const { hive } = town;
				const all = stalksOf(town, low);
				expect(all.length).toBeGreaterThan(low ? 12 : 25);
				for (const { at, tall } of all) {
					const [dx, dz] = [at[0] - hive.x, at[2] - hive.z];
					const r = Math.hypot(dx, dz);
					expect(r).toBeGreaterThan(HIVE.rim.crest[1]);
					expect(r).toBeLessThan(HIVE.rim.outer);
					expect(at[1]).toBe(landTop(town, at[0], at[2]));
					expect(tall).toBeGreaterThan(5);
					for (const p of town.flowers ?? [])
						expect(Math.hypot(p.x - at[0], p.z - at[2])).toBeGreaterThanOrEqual(STALK_LOOK.flowers);
				}
				// Some on every side.
				const sides = new Set(
					all.map(({ at }) =>
						Math.floor(Math.atan2(at[0] - hive.x, at[2] - hive.z) / (Math.PI / 2))
					)
				);
				expect(sides.size).toBe(4);
			}
	});

	it('leave each way in open as wide as the big one, bent over or not', () => {
		const half = HIVE.doors[0].outline.at(-1)![0];
		for (const town of towns) {
			const { positions: p } = stalksShape(town, false);
			for (const a of town.hive.gaps)
				for (let i = 0; i < p.length; i += 3) {
					const [dx, dz] = [p[i]! - town.hive.x, p[i + 2]! - town.hive.z];
					if (dx * Math.sin(a) + dz * Math.cos(a) < 0) continue;
					expect(Math.abs(dx * Math.cos(a) - dz * Math.sin(a))).toBeGreaterThan(half + 2);
				}
		}
	});

	it('are sound, the same each time, and few triangles', () => {
		const town = towns[0]!;
		for (const low of [false, true]) {
			const g = stalksShape(town, low);
			const again = stalksShape(town, low);
			expect([again.positions, again.normals]).toEqual([g.positions, g.normals]);
			expect([...g.positions, ...g.normals, ...g.colors, ...g.bary].every(Number.isFinite)).toBe(
				true
			);
			for (let i = 0; i < g.normals.length; i += 3)
				expect(Math.hypot(g.normals[i]!, g.normals[i + 1]!, g.normals[i + 2]!)).toBeCloseTo(1, 4);
			expect(g.positions.length / 9).toBeLessThan(low ? 3000 : 8000);
		}
	});
});
