// Seams inside the buildings (#408), shared by two test files (#472):
// seams.test.ts checks a seeded sample of buildings, in ci:fast;
// seams.sweep.test.ts every wedge of several cities (#745), in `npm test`,
// `npm run ci` and CI's `ci` job.
//
// The city's cel shader inks every face's border, so a wall drawn as several
// pieces showed a dark line wherever one piece met the next; and a floor,
// ceiling or wall top that met itself at T-junctions rasterised with
// pinholes. These find both, on the drawn arrays.
//
// Not a test file itself: it only registers tests when one of those calls it.
import { expect, it } from 'vitest';
import { interiorFor, type Interior } from '../../core/city/interior';
import type { CityLayout } from '../../core/city/layout';
import { macrossCity } from '../../core/city/levels';
import type { Geo } from './geometry';
import { buildInterior } from './interior';
import { wedgesOf } from './slantRoof.checks';

type V = [number, number, number];

export interface Quad {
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
export function quadsOf(g: Geo): Quad[] {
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
export function seamsOf(g: Geo, max = 6): { count: number; where: string[] } {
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
export function tJunctions(g: Geo, ys: readonly number[]): number {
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

/** Every height a floor, ceiling or wall top lies at: its floors and ceilings, and the headhouse's. */
export function slabHeights(inside: Interior): number[] {
	return [
		...inside.floors.flatMap((f) => [f.y, f.ceiling]),
		...(inside.roof ? [inside.roof.ceiling] : [])
	];
}

/** What is wrong with one building's seams: an inked line through one surface, or a T-junction. */
export function seamFaults(layout: CityLayout, id: number): string[] {
	const inside = interiorFor(layout, id);
	const g = buildInterior(inside, layout.buildings[id]!).solid;
	const out: string[] = [];
	const { count, where } = seamsOf(g);
	if (count) out.push(`building ${id}: ${count} inked seams: ${where.join('; ')}`);
	const t = tJunctions(g, slabHeights(inside));
	if (t) out.push(`building ${id}: ${t} T-junctions in a floor, ceiling or wall top`);
	return out;
}

/** Registers the checks over every slanted-roof building of `seeds` (#745). */
export function wedgeSeamChecks(seeds: readonly number[]) {
	for (const seed of seeds)
		it(`welds every slanted-roof building of city ${seed} (#745)`, () => {
			const layout = macrossCity(seed);
			const ids = wedgesOf(layout);
			expect(ids.length, `city ${seed} has wedges`).toBeGreaterThan(0);
			expect(ids.flatMap((id) => seamFaults(layout, id))).toEqual([]);
		});
}
