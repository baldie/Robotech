// Seams inside the buildings (#408). The city's cel shader inks every face's
// border, so a wall drawn as several pieces showed a dark line wherever one
// piece met the next: up from every window and door head to the ceiling, and
// round the stairwell at every storey, where each floor's core walls stack
// on the last. And a floor cut round the stair hole met itself at T-junctions,
// which rasterise with pinholes. These hold both shut, on the drawn arrays,
// for a sample; seams.sweep.test.ts holds them for every wedge (#745).
import { describe, expect, it } from 'vitest';
import {
	interiorFor,
	minusRect,
	pickInteriorView,
	type Interior,
	type XZ
} from '../../core/city/interior';
import { cityLayout } from '../../core/city/layout';
import { buildInterior, HEAD_DROP, weld } from './interior';
import { quadsOf, seamsOf, slabHeights, tJunctions } from './seams.checks';

// Options > Experimental > Start in: Inside a building, on the visual check's
// city (seed 5) and the stairwell test's (seed 1), and a spread of others. Seed 1's
// picks are in its straight-walled city (#672), where they were made: the hull cuts
// building 0, the chamfer, down to a wedge.
const one = cityLayout(1, { hull: false });
const cases = [
	...[5, 1].map((seed) => {
		const city = seed === 1 ? one : cityLayout(seed);
		return { city, id: pickInteriorView('?at=inside', city)!.building };
	}),
	...[0, 31, 77, 140].map((id) => ({ city: one, id })),
	// Open wells and roof exits (#409): the first buildings with two wells and a
	// headhouse, a well from the ground floor, and a well under a parapeted roof.
	// Square-cornered ones: a chamfered tower's window heads flush with its
	// ceilings meet the ceiling's cut corners at T-junctions of their own (#428).
	...[
		(i: Interior) => i.wells.length === 2 && i.roof !== null,
		(i: Interior) => i.wells.some((w) => w.lower === 0),
		(i: Interior) => i.wells.length > 0 && i.roof?.edge === 'parapet'
	].map((want) => {
		const city = one;
		const id = city.buildings.findIndex(
			(b, k) => b.parts.every((p) => p.shape === 'box') && want(interiorFor(city, k))
		);
		return { city, id };
	}),
	// Chamfered towers (#428): the cut corners, where window heads flush with
	// the ceiling once met the ceiling's diagonal edges at T-junctions. The
	// issue's own (seed 1, building 2, two open wells), one with a roof exit,
	// one with a single well. (Building 0 above is a chamfer too.)
	{ city: one, id: 2 },
	...[(i: Interior) => i.roof !== null, (i: Interior) => i.wells.length === 1].map((want) => {
		const city = one;
		const id = city.buildings.findIndex(
			(b, k) => b.parts.some((p) => p.shape === 'chamfer') && want(interiorFor(city, k))
		);
		return { city, id };
	}),
	// A slanted roof (#745): the issue's own, its top floor's wall tops under
	// the vault (#714), where a wall butting on another met its top at a T. In the
	// straight-walled city, where it was picked (#672).
	{ city: one, id: 28 }
];

describe('inside a building, seams (#408)', () => {
	it('covers an open well and a headhouse (#409)', () => {
		const insides = cases.map(({ city, id }) => interiorFor(city, id));
		expect(cases.every(({ id }) => id >= 0)).toBe(true);
		expect(insides.some((i) => i.wells.length > 0)).toBe(true);
		expect(insides.some((i) => i.roof !== null)).toBe(true);
	});

	it('covers chamfered towers (#428)', () => {
		const chamfered = cases.filter(({ city, id }) =>
			city.buildings[id]?.parts.some((p) => p.shape === 'chamfer')
		);
		expect(chamfered.length).toBeGreaterThanOrEqual(3);
		expect(
			new Set(chamfered.map(({ city, id }) => `${city.seed}:${id}`)).size
		).toBeGreaterThanOrEqual(3);
	});

	it('covers a slanted roof, its walls capped under the vault (#745)', () => {
		const { city, id } = cases.at(-1)!;
		expect(city.buildings[id]!.parts.some((p) => p.shape === 'wedge')).toBe(true);
		expect(interiorFor(city, id).floors.some((f) => f.vault)).toBe(true);
	});

	it('inks no line where a wall, the stairwell or a door head runs on as one surface', () => {
		for (const { city, id } of cases) {
			const inside = interiorFor(city, id % city.buildings.length);
			const g = buildInterior(inside, city.buildings[id % city.buildings.length]!).solid;
			const { count, where } = seamsOf(g);
			expect(count, `seed ${city.seed} building ${id}: ${where.join('; ')}`).toBe(0);
		}
	});

	it('still inks the stair, the doorways and the walls where they meet the floor', () => {
		const { city, id } = cases[0]!;
		const g = buildInterior(interiorFor(city, id), city.buildings[id]!).solid;
		const quads = quadsOf(g);
		expect(quads.filter((q) => q.inked).length).toBeGreaterThan(500);
	});

	it('cuts the floor and ceiling round the stair hole, and welds wall tops under a vault, with no T-junction (#745)', () => {
		for (const { city, id } of cases) {
			const inside = interiorFor(city, id % city.buildings.length);
			const g = buildInterior(inside, city.buildings[id % city.buildings.length]!).solid;
			expect(tJunctions(g, slabHeights(inside)), `seed ${city.seed} building ${id}`).toBe(0);
		}
	});
	it('draws a window head flush with the ceiling a hair under it, not in its plane (#428)', () => {
		for (const { city, id } of cases) {
			const inside = interiorFor(city, id);
			const g = buildInterior(inside, city.buildings[id]!).solid;
			const P = g.positions,
				N = g.normals,
				C = g.colors,
				I = g.indices;
			const colour = (v: number) => [0, 1, 2].map((k) => C[v * 4 + k]!.toFixed(3)).join();
			for (const f of inside.floors) {
				if (!f.perimeter.some((w) => w.holes.some((h) => Math.abs(h.y1 - f.ceiling) < 1e-3)))
					continue;
				const inPlane = new Set<string>();
				const under = new Set<string>();
				for (let t = 0; t < I.length; t += 3) {
					const v = I[t]!;
					if (N[v * 3 + 1]! !== -1) continue;
					const y = P[v * 3 + 1]!;
					if (Math.abs(y - f.ceiling) < 1e-4) inPlane.add(colour(v));
					else if (Math.abs(y - (f.ceiling - HEAD_DROP)) < 1e-4) under.add(colour(v));
				}
				const where = `seed ${city.seed} building ${id} y ${f.ceiling}`;
				// The heads just under the ceiling, and none of their colour in its plane.
				expect(under.size, where).toBeGreaterThan(0);
				for (const c of under) expect(inPlane.has(c), where).toBe(false);
			}
		}
	});
});

describe('weld', () => {
	const square: XZ[] = [
		[0, 0],
		[10, 0],
		[10, 10],
		[0, 10]
	];
	const hole = { x0: 4, x1: 6, z0: 3, z1: 7 };

	it('puts every corner the pieces share on both pieces, and covers the same floor', () => {
		const pieces = weld(minusRect(square, hole));
		const area = (p: readonly XZ[]) =>
			Math.abs(
				p.reduce((s, a, i) => {
					const b = p[(i + 1) % p.length]!;
					return s + a[0] * b[1] - b[0] * a[1];
				}, 0)
			) / 2;
		expect(pieces.reduce((s, p) => s + area(p), 0)).toBeCloseTo(100 - 8, 6);
		const below = pieces.find((p) => p.every((v) => v[1] <= 3 + 1e-9))!;
		for (const corner of [
			[4, 3],
			[6, 3]
		])
			expect(below.some((v) => v[0] === corner[0] && v[1] === corner[1])).toBe(true);
	});

	it('starts each piece off its split edges, so a fan from the first corner meets every neighbour corner to corner', () => {
		for (const p of weld(minusRect(square, hole))) {
			const first = p[0]!;
			// The first corner is never on the hole's line through a T: z 3 or 7 with x strictly inside.
			const onSplit =
				(Math.abs(first[1] - 3) < 1e-9 || Math.abs(first[1] - 7) < 1e-9) &&
				p.filter((v) => Math.abs(v[1] - first[1]) < 1e-9).length > 2;
			expect(onSplit).toBe(false);
		}
	});
});
