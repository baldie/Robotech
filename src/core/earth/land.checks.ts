// What land.test.ts (a few seeds) and land.sweep.test.ts (many) both hold the land to (#2891).
import { expect } from 'vitest';
import { SIDEWALK } from '../city/layout';
import { COVER, DUNES, landTop, outwards, RINGS } from './land';
import { TOWN, townLayout } from './town';

/** A person's eyes standing up (m): what stands under this hides nobody on their feet. */
const EYES = 1.55;

/** How much of the ring from `a` to `b` m out has something over `EYES` on it, per 10,000 m². */
function hides(seed: number, a: number, b: number): number {
	const t = townLayout(seed);
	const tall = [
		...t.props.filter((p) => p.kind === 'tree' && p.y === 0).map((p) => ({ x: p.x, z: p.z, w: 1 })),
		// A house hides far more than a tree or a heap.
		...t.buildings.map(({ lot }) => ({
			x: (lot.x0 + lot.x1) / 2,
			z: (lot.z0 + lot.z1) / 2,
			w: 6
		})),
		...t
			.land!.filter((m) => m.kind !== 'dune' && m.box.center.y + m.box.half.y > EYES)
			.map((m) => ({ ...m.box.center, w: 1 }))
	].filter((p) => {
		const d = outwards(p.x, p.z);
		return d >= a && d < b;
	});
	// A ring round the spine: two half circles and the straights between.
	const area = Math.PI * (b * b - a * a) + 4 * RINGS.spine * (b - a);
	return (tall.reduce((n, p) => n + p.w, 0) / area) * 1e4;
}

/** The land of `seed`: cover thinning out ring by ring to none, clear of the roads, the houses and the trees. */
export function checkLand(seed: number): void {
	const t = townLayout(seed);
	const land = t.land!;
	const town = hides(seed, 0, RINGS.green[0] + 35),
		ruins = hides(seed, RINGS.green[1] - 40, RINGS.sand[0] + 40),
		sand = hides(seed, RINGS.sand[1], 800);
	expect(town, `seed ${seed}, most in town`).toBeGreaterThan(ruins * 2);
	expect(ruins, `seed ${seed}, some in the ruins`).toBeGreaterThan(0);
	expect(sand, `seed ${seed}, none on the sand`).toBe(0);
	expect(land.filter((m) => m.kind === 'plinth').length, `seed ${seed}, lots`).toBe(COVER.lots);
	expect(land.filter((m) => m.kind === 'dune').length, `seed ${seed}, dunes`).toBeGreaterThan(150);
	// The sand rolls, and never over a person's middle: however two dunes meet, the higher is the ground.
	for (const m of land)
		if (m.kind === 'dune')
			expect(m.box.center.y + m.box.half.y, `seed ${seed}, a dune`).toBeLessThanOrEqual(
				DUNES.tall[1] + 1e-9
			);
	// Nothing rises on a road, at a house's wall or round a tree.
	for (const s of t.streets)
		for (let a = s.from; a <= s.to; a += 6)
			for (const across of [-1, 0, 1]) {
				const off = s.at + across * (s.width / 2 + SIDEWALK / 2);
				const [x, z] = s.axis === 'x' ? [a, off] : [off, a];
				expect(landTop(t, x, z), `seed ${seed}, on a road`).toBe(0);
			}
	for (const { lot } of t.buildings)
		for (const x of [lot.x0 - 2, (lot.x0 + lot.x1) / 2, lot.x1 + 2])
			for (const z of [lot.z0 - 2, (lot.z0 + lot.z1) / 2, lot.z1 + 2])
				expect(landTop(t, x, z), `seed ${seed}, at a house`).toBe(0);
	const trees = t.props.filter((p) => p.kind === 'tree' && p.y === 0);
	for (const p of trees) expect(landTop(t, p.x, p.z), `seed ${seed}, under a tree`).toBe(0);
	const young = trees.filter((p) => p.size < 0.6);
	expect(young.length, `seed ${seed}, young trees`).toBeGreaterThan(COVER.saplings * 0.8);
	expect(trees.length, `seed ${seed}, sparse`).toBeLessThan(TOWN.houses * 4);
}
