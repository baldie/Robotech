// Seams inside the buildings (#408). The city's cel shader inks every face's
// border, so a wall drawn as several pieces showed a dark line wherever one
// piece met the next: up from every window and door head to the ceiling, and
// round the stairwell at every storey, where each floor's core walls stack
// on the last. And a floor cut round the stair hole met itself at T-junctions,
// which rasterise with pinholes. These hold both shut, on the drawn arrays.
import { describe, expect, it } from 'vitest';
import {
	interiorFor,
	minusRect,
	pickInteriorView,
	type Interior,
	type XZ
} from '../../core/city/interior';
import { cityLayout } from '../../core/city/layout';
import type { Geo } from './geometry';
import { buildInterior, HEAD_DROP, weld } from './interior';

type V = [number, number, number];

interface Quad {
	p: V[];
	n: V;
	d: number;
	/** Each corner's place in the ink's frame, and the frame's size. */
	uv: [number, number][];
	size: [number, number];
	inked: boolean;
	colour: string;
}

const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const subV = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const crossV = (a: V, b: V): V => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0]
];

/** The Geo's quads: four corners, two triangles (start, +1, +2), (start, +2, +3). */
function quadsOf(g: Geo): Quad[] {
	const P = g.positions,
		N = g.normals,
		U = g.uvs,
		F = g.faces,
		C = g.colors,
		I = g.indices;
	const out: Quad[] = [];
	for (let t = 0; t + 5 < I.length;) {
		const s = I[t]!;
		const isQuad =
			I[t + 1] === s + 1 &&
			I[t + 2] === s + 2 &&
			I[t + 3] === s &&
			I[t + 4] === s + 2 &&
			I[t + 5] === s + 3;
		if (!isQuad) {
			t += 3;
			continue;
		}
		const p = [0, 1, 2, 3].map((k): V => [
			P[(s + k) * 3]!,
			P[(s + k) * 3 + 1]!,
			P[(s + k) * 3 + 2]!
		]);
		const n: V = [N[s * 3]!, N[s * 3 + 1]!, N[s * 3 + 2]!];
		const size: [number, number] = [F[s * 4]!, F[s * 4 + 1]!];
		out.push({
			p,
			n,
			d: dot(n, p[0]!),
			uv: [0, 1, 2, 3].map((k): [number, number] => [U[(s + k) * 2]!, U[(s + k) * 2 + 1]!]),
			size,
			inked: (F[s * 4 + 3]! & 2) === 0 && size[0] > 0 && size[1] > 0,
			colour: [0, 1, 2].map((k) => C[s * 4 + k]!.toFixed(3)).join()
		});
		t += 6;
	}
	return out;
}

/** Is x on the quad (in its plane): on the same side of all four edges, whichever way they wind? */
function contains(q: Quad, x: V): boolean {
	let pos = 0,
		neg = 0;
	for (let i = 0; i < 4; i++) {
		const a = q.p[i]!,
			b = q.p[(i + 1) % 4]!;
		const s = dot(crossV(subV(b, a), subV(x, a)), q.n);
		if (s > 1e-9) pos++;
		else if (s < -1e-9) neg++;
	}
	return pos === 0 || neg === 0;
}

/**
 * Every inked edge with the same surface running on past it: a coplanar face
 * turned the same way, in the same colour, a centimetre over the line.
 */
function seamsOf(g: Geo, max = 6): { count: number; where: string[] } {
	const quads = quadsOf(g);
	const planeKey = (n: V, d: number) =>
		`${n.map((c) => Math.round(c * 100)).join()}|${Math.round(d * 20)}`;
	const byPlane = new Map<string, Quad[]>();
	for (const q of quads) {
		// File each quad under its plane and the neighbouring buckets, so a plane on a bucket line still meets.
		for (const dd of [-0.02, 0, 0.02]) {
			const k = planeKey(q.n, q.d + dd);
			const list = byPlane.get(k) ?? [];
			if (!list.includes(q)) list.push(q);
			byPlane.set(k, list);
		}
	}
	const where: string[] = [];
	let count = 0;
	const near = (a: number, b: number) => Math.abs(a - b) < 1e-4;
	for (const q of quads) {
		if (!q.inked) continue;
		const mid: V = [0, 1, 2].map((k) => q.p.reduce((s, p) => s + p[k]!, 0) / 4) as V;
		for (let i = 0; i < 4; i++) {
			const j = (i + 1) % 4;
			const [ua, va] = q.uv[i]!,
				[ub, vb] = q.uv[j]!;
			// Inked: the edge runs along the ink frame's border.
			const onBorder =
				(near(ua, 0) && near(ub, 0)) ||
				(near(ua, q.size[0]) && near(ub, q.size[0])) ||
				(near(va, 0) && near(vb, 0)) ||
				(near(va, q.size[1]) && near(vb, q.size[1]));
			if (!onBorder) continue;
			const a = q.p[i]!,
				b = q.p[j]!;
			const e = subV(b, a);
			// Out of the quad across this edge, in its plane.
			let out = crossV(e, q.n);
			if (dot(out, subV(a, mid)) < 0) out = [-out[0], -out[1], -out[2]];
			const l = Math.hypot(...out);
			out = [out[0] / l, out[1] / l, out[2] / l];
			for (const t of [0.1, 0.3, 0.5, 0.7, 0.9]) {
				const x: V = [
					a[0] + e[0] * t + out[0] * 0.01,
					a[1] + e[1] * t + out[1] * 0.01,
					a[2] + e[2] * t + out[2] * 0.01
				];
				const other = (byPlane.get(planeKey(q.n, q.d)) ?? []).find(
					(r) =>
						r !== q &&
						r.colour === q.colour &&
						dot(r.n, q.n) > 0.999 &&
						Math.abs(dot(r.n, x) - r.d) < 1e-3 &&
						contains(r, x)
				);
				if (other) {
					count++;
					if (where.length < max)
						where.push(
							`line at (${x.map((c) => c.toFixed(2)).join(', ')}) facing ${q.n.map((c) => c.toFixed(2)).join(',')}`
						);
					break;
				}
			}
		}
	}
	return { count, where };
}

/**
 * Corners lying part way along another triangle's edge in one floor or
 * ceiling: T-junctions. Only the slab's own faces (drawn without ink); a
 * landing's edge meets the hole's under the core wall's face, out of sight.
 */
function tJunctions(g: Geo, ys: readonly number[]): number {
	const P = g.positions,
		N = g.normals,
		F = g.faces,
		I = g.indices;
	let count = 0;
	for (const y of ys)
		for (const up of [1, -1]) {
			const tris: number[][] = [];
			for (let t = 0; t < I.length; t += 3) {
				const k = [I[t]!, I[t + 1]!, I[t + 2]!];
				if ((F[k[0]! * 4 + 3]! & 2) === 0) continue;
				if (k.some((v) => Math.abs(P[v * 3 + 1]! - y) > 1e-4 || N[v * 3 + 1]! !== up)) continue;
				tris.push(k);
			}
			// A piece's outline: the edges only one of its triangles has (a fan's diagonals have two).
			const uses = new Map<string, number>();
			const key = (i: number, j: number) => (i < j ? `${i}_${j}` : `${j}_${i}`);
			for (const k of tris)
				for (let i = 0; i < 3; i++) {
					const e = key(k[i]!, k[(i + 1) % 3]!);
					uses.set(e, (uses.get(e) ?? 0) + 1);
				}
			const xz = (v: number): [number, number] => [P[v * 3]!, P[v * 3 + 2]!];
			const verts = tris.flat().map(xz);
			for (const k of tris)
				for (let i = 0; i < 3; i++) {
					if (uses.get(key(k[i]!, k[(i + 1) % 3]!))! > 1) continue;
					const a = xz(k[i]!),
						b = xz(k[(i + 1) % 3]!);
					const d = [b[0] - a[0], b[1] - a[1]];
					const l2 = d[0]! * d[0]! + d[1]! * d[1]!;
					if (l2 < 1e-10) continue;
					const hit = verts.some((v) => {
						const s = ((v[0] - a[0]) * d[0]! + (v[1] - a[1]) * d[1]!) / l2;
						if (s < 1e-5 || s > 1 - 1e-5) return false;
						const off = Math.abs((v[0] - a[0]) * d[1]! - (v[1] - a[1]) * d[0]!) / Math.sqrt(l2);
						return off < 1e-4;
					});
					if (hit) count++;
				}
		}
	return count;
}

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
	})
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

	it('cuts the floor and ceiling round the stair hole with no T-junction', () => {
		for (const { city, id } of cases) {
			const inside = interiorFor(city, id % city.buildings.length);
			const g = buildInterior(inside, city.buildings[id % city.buildings.length]!).solid;
			const ys = [
				...inside.floors.flatMap((f) => [f.y, f.ceiling]),
				...(inside.roof ? [inside.roof.ceiling] : [])
			];
			expect(tJunctions(g, ys), `seed ${city.seed} building ${id}`).toBe(0);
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
