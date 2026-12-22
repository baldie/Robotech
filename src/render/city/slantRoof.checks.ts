// Slanted roofs built honestly (#714), shared by two test files (#472):
// slantRoof.test.ts checks a seeded sample of the wedges, in ci:fast;
// slantRoof.sweep.test.ts every wedge of several cities, in `npm test`,
// `npm run ci` and CI's `ci` job.
//
// Not a test file itself: it only registers tests when one of those calls it.
import { expect, it } from 'vitest';
import {
	ceilingAt,
	interiorFor,
	LIFT,
	SKIN,
	SLAB,
	type Floor,
	type PerimeterWall
} from '../../core/city/interior';
import type { CityLayout } from '../../core/city/layout';
import { macrossCity } from '../../core/city/levels';
import { wallTopAt } from '../../core/city/stairFrame';
import type { Geo } from './geometry';
import { buildInterior } from './interior';

type V = [number, number, number];
interface Tri {
	readonly a: V;
	readonly b: V;
	readonly c: V;
	/** Its facing, as the cel shader culls: cross(c - a, b - a) (geometry.ts). */
	readonly n: V;
}

function trianglesOf(...geos: Geo[]): Tri[] {
	const out: Tri[] = [];
	for (const g of geos) {
		const p = g.positions,
			ix = g.indices;
		const at = (i: number): V => [p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!];
		for (let t = 0; t < ix.length; t += 3) {
			const a = at(ix[t]!),
				b = at(ix[t + 1]!),
				c = at(ix[t + 2]!);
			const u = [c[0] - a[0], c[1] - a[1], c[2] - a[2]],
				v = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
			out.push({
				a,
				b,
				c,
				n: [
					u[1]! * v[2]! - u[2]! * v[1]!,
					u[2]! * v[0]! - u[0]! * v[2]!,
					u[0]! * v[1]! - u[1]! * v[0]!
				]
			});
		}
	}
	return out;
}

/** Distances along the ray from o in direction d at which it meets `tris`, with each one's facing. */
function hits(tris: readonly Tri[], o: V, d: V): { t: number; n: V }[] {
	const out: { t: number; n: V }[] = [];
	for (const { a, b, c, n } of tris) {
		const e1: V = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
		const e2: V = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
		const p: V = [
			d[1] * e2[2] - d[2] * e2[1],
			d[2] * e2[0] - d[0] * e2[2],
			d[0] * e2[1] - d[1] * e2[0]
		];
		const det = e1[0] * p[0] + e1[1] * p[1] + e1[2] * p[2];
		if (Math.abs(det) < 1e-12) continue;
		const s: V = [o[0] - a[0], o[1] - a[1], o[2] - a[2]];
		const u = (s[0] * p[0] + s[1] * p[1] + s[2] * p[2]) / det;
		if (u < -1e-6 || u > 1 + 1e-6) continue;
		const q: V = [
			s[1] * e1[2] - s[2] * e1[1],
			s[2] * e1[0] - s[0] * e1[2],
			s[0] * e1[1] - s[1] * e1[0]
		];
		const v = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / det;
		if (v < -1e-6 || u + v > 1 + 1e-6) continue;
		const t = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det;
		if (t > 0) out.push({ t, n });
	}
	return out;
}

/**
 * Triangles binned by their extent on a plane, `cell` metres a bin: a ray
 * straight across that plane need only look in its own bin.
 */
function binned(tris: readonly Tri[], key: (p: V) => [number, number], cell: number) {
	const bins = new Map<string, Tri[]>();
	for (const t of tris) {
		const ps = [key(t.a), key(t.b), key(t.c)];
		const i0 = Math.floor(Math.min(...ps.map((p) => p[0])) / cell),
			i1 = Math.floor(Math.max(...ps.map((p) => p[0])) / cell),
			j0 = Math.floor(Math.min(...ps.map((p) => p[1])) / cell),
			j1 = Math.floor(Math.max(...ps.map((p) => p[1])) / cell);
		for (let i = i0; i <= i1; i++)
			for (let j = j0; j <= j1; j++) {
				const k = `${i},${j}`;
				const list = bins.get(k);
				if (list) list.push(t);
				else bins.set(k, [t]);
			}
	}
	return (p: V): readonly Tri[] => {
		const [u, v] = key(p);
		return bins.get(`${Math.floor(u / cell)},${Math.floor(v / cell)}`) ?? [];
	};
}

/** The ids of the city's slanted-roof buildings. */
export function wedgesOf(layout: CityLayout): number[] {
	const out: number[] = [];
	layout.buildings.forEach((b, id) => {
		if (b.parts.some((p) => p.shape === 'wedge' && p.slope)) out.push(id);
	});
	return out;
}

/** Room to spare off the walls and corners when sampling: columns, reveals, the panes' frames. */
const STEP = 1.7;

/**
 * What is wrong with a slanted-roof building's top floor (#714), as lines: none
 * when its ceiling is the roof's underside over every point of it, nothing of
 * the inside stands through the roof, and every wall is closed (wall or pane)
 * from the floor up to that ceiling.
 */
export function slantRoofFaults(
	layout: CityLayout,
	id: number,
	/** Hold the old shortcut (`?slantroof=old`) to the same line: the checks' own check. */
	strict = false
): string[] {
	const b = layout.buildings[id]!;
	const part = b.parts.at(-1)!;
	const inside = interiorFor(layout, id);
	const k = inside.floors.length - 1;
	const f = inside.floors[k]!;
	const faults: string[] = [];
	const say = (s: string) => faults.length < 8 && faults.push(`building ${id}: ${s}`);
	if (!part.slope || (part.slope.hollow && !strict)) return faults;
	if (f.part !== b.parts.length - 1) say('the top floor is not in the slanted part');
	if (!f.vault) say('the top floor has no vault');
	// The roof's own underside: a slab under its top, as every floor's ceiling is under the next.
	const under = (x: number, z: number) => wallTopAt(part, x, z) + LIFT - SLAB;
	if (f.vault)
		for (const [x, z] of [
			[part.x0, part.z0],
			[part.x1, part.z0],
			[part.x1, part.z1],
			[part.x0, part.z1]
		] as const) {
			const y = ceilingAt(f, x, z);
			if (Math.abs(y - under(x, z)) > 1e-6)
				say(
					`the vault at (${x}, ${z}) is ${y.toFixed(2)}, the roof's underside ${under(x, z).toFixed(2)}`
				);
			if (y < f.ceiling - 1e-6) say(`the vault at (${x}, ${z}) dips under the storey's ceiling`);
		}
	const g = buildInterior(inside, b, { floors: [k], leaves: false });
	const tris = trianglesOf(g.solid, g.glass);
	const over = binned(tris, (p) => [p[0], p[2]], 2);
	// Nothing of the inside through the roof.
	const pos = g.solid.positions;
	for (let i = 0; i < pos.length; i += 3) {
		const x = pos[i]!,
			y = pos[i + 1]!,
			z = pos[i + 2]!;
		if (y > under(x, z) + 1e-3) {
			say(
				`a vertex at (${x.toFixed(1)}, ${y.toFixed(2)}, ${z.toFixed(1)}) stands through the roof`
			);
			break;
		}
	}
	// The ceiling: over every point of the floor, the last thing up is the roof's
	// underside, facing down into the room. No void, nothing seen through.
	const m = 0.6;
	sky: for (let x = part.x0 + m; x <= part.x1 - m; x += STEP)
		for (let z = part.z0 + m; z <= part.z1 - m; z += STEP) {
			const o: V = [x, f.y + 0.3, z];
			const up = hits(over(o), o, [0, 1, 0]);
			const top = up.reduce((best, h) => (h.t > best.t ? h : best), { t: -1, n: [0, 0, 0] as V });
			const want = under(x, z) - (f.y + 0.3);
			if (top.t < 0 || Math.abs(top.t - want) > 0.03 || top.n[1] >= 0) {
				say(`no ceiling over (${x.toFixed(1)}, ${z.toFixed(1)})`);
				break sky;
			}
		}
	for (const w of f.perimeter) wallFaults(w, f, under, tris, say);
	return faults;
}

/** A wall closed from the floor to the vault: from just inside it, every ray out meets wall or pane. */
function wallFaults(
	w: PerimeterWall,
	f: Floor,
	under: (x: number, z: number) => number,
	all: readonly Tri[],
	say: (s: string) => void
) {
	const l = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
	const dir: [number, number] = [(w.b[0] - w.a[0]) / l, (w.b[1] - w.a[1]) / l];
	const back = 0.6;
	// Only what stands near the wall (the ray is short), binned along it and up it.
	const near = binned(
		all.filter((t) =>
			[t.a, t.b, t.c].some(
				(p) => Math.abs((p[0] - w.a[0]) * w.out[0] + (p[2] - w.a[1]) * w.out[1]) < back + 0.2
			)
		),
		(p) => [(p[0] - w.a[0]) * dir[0] + (p[2] - w.a[1]) * dir[1], p[1]],
		1
	);
	for (let u = 0.35; u < l - 0.35; u += STEP * 0.6) {
		const x = w.a[0] + dir[0] * u,
			z = w.a[1] + dir[1] * u;
		const top = under(x - w.out[0] * SKIN, z - w.out[1] * SKIN);
		for (let y = f.y + 0.15; y < top - 0.08; y += 0.7) {
			if (w.doors.some((d) => u > d.u0 - 0.05 && u < d.u1 + 0.05 && y < d.y1 + 0.05)) continue;
			const o: V = [x - w.out[0] * back, y, z - w.out[1] * back];
			const out = hits(near(o), o, [w.out[0], 0, w.out[1]]);
			if (!out.some((h) => h.t > back - SKIN - 0.02 && h.t < back + 0.02)) {
				say(
					`the wall ${w.a.map((v) => v.toFixed(0))}-${w.b.map((v) => v.toFixed(0))} is open at ${u.toFixed(1)} m, ${y.toFixed(1)} m up`
				);
				return;
			}
		}
	}
}

/** Registers the checks over the wedges of `seeds`, every `stride`th of each city's. */
export function slantRoofChecks(seeds: readonly number[], stride: number) {
	for (const seed of seeds)
		it(`builds every slanted roof of city ${seed} honestly${stride > 1 ? `, every ${stride}th` : ''} (#714)`, () => {
			const layout = macrossCity(seed);
			const ids = wedgesOf(layout).filter((_, i) => i % stride === 0);
			expect(ids.length).toBeGreaterThan(0);
			expect(ids.flatMap((id) => slantRoofFaults(layout, id))).toEqual([]);
		});
}
