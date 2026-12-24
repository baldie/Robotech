// `npx tsx tools/assets/hullFit.ts` (#2878): makes the SDF-1's collision hull
// out of the ship as it is drawn, and writes it to
// src/core/collision/sdf1bHull.ts. Run it again whenever the sealed model
// changes; hullFit.test.ts fails until then.
//
// It takes the model's triangles, less what no open air touches, simplifies them
// to about LOOSE, and joins flat neighbours into plates. The game makes each plate a thin solid
// (core/collision/sdf1b.ts).
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { MeshoptSimplifier } from 'meshoptimizer';
import { format, resolveConfig } from 'prettier';
import { encodeHull, type HullMesh } from '../../src/core/collision/hullCode';
import {
	along,
	cross,
	distanceTo,
	dot,
	eachPoint,
	hullTriangles,
	len,
	openAir,
	seen,
	sub,
	type Tri,
	type V
} from './hullMesh';

/** How far the simplifier may move the hull (canon metres: 2.5 m in the game); nowhere more than twice that. */
const LOOSE = 0.5;
const OUT = resolve(import.meta.dirname, '../../src/core/collision/sdf1bHull.ts');

/** Triangles over shared corners. */
interface Mesh {
	points: V[];
	tris: [number, number, number][];
}

function weld(tris: readonly Tri[]): Mesh {
	const ids = new Map<string, number>();
	const points: V[] = [];
	const id = (v: V) => {
		const k = v.map((x) => Math.round(x * 50)).join();
		let i = ids.get(k);
		if (i === undefined) {
			i = points.push(v) - 1;
			ids.set(k, i);
		}
		return i;
	};
	const out: Mesh['tris'] = [];
	for (const [a, b, c] of tris) {
		const t: [number, number, number] = [id(a), id(b), id(c)];
		if (t[0] !== t[1] && t[1] !== t[2] && t[0] !== t[2]) out.push(t);
	}
	return { points, tris: out };
}

/** The mesh's joined-up parts. */
function parts({ points, tris }: Mesh): Mesh['tris'][] {
	const parent = points.map((_, i) => i);
	const find = (i: number): number => {
		while (parent[i] !== i) i = parent[i] = parent[parent[i]!]!;
		return i;
	};
	for (const [a, b, c] of tris) {
		parent[find(b)] = find(a);
		parent[find(c)] = find(a);
	}
	const out = new Map<number, Mesh['tris']>();
	for (const t of tris) {
		const k = find(t[0]);
		const list = out.get(k);
		if (list) list.push(t);
		else out.set(k, [t]);
	}
	return [...out.values()];
}

/**
 * One part simplified. The simplifier's own error is an estimate, and now and
 * then it leaves a triangle standing well out of the part, so each result is
 * measured both ways, and a bad one is done again, tighter.
 */
function simplified(points: readonly V[], part: Mesh['tris']): Mesh['tris'] {
	const solid = (tris: Mesh['tris']) => tris.map((t) => t.map((i) => points[i]!) as Tri);
	const strays = (from: readonly Tri[], to: readonly Tri[]) => {
		const distance = distanceTo(to);
		let far = false;
		for (const t of from) {
			if (far) break;
			eachPoint(t, 1, (p) => (far ||= distance(p, 2 * LOOSE + 0.1, 2 * LOOSE) > 2 * LOOSE));
		}
		return far;
	};
	const before = solid(part);
	for (let loose = LOOSE; loose > LOOSE / 10; loose /= 2) {
		const [indices] = MeshoptSimplifier.simplify(
			new Uint32Array(part.flat()),
			new Float32Array(points.flat()),
			3,
			0,
			loose,
			['ErrorAbsolute']
		);
		const tris: Mesh['tris'] = [];
		for (let i = 0; i < indices.length; i += 3)
			tris.push([indices[i]!, indices[i + 1]!, indices[i + 2]!]);
		const after = solid(tris);
		if (tris.length && !strays(after, before) && !strays(before, after)) return tris;
	}
	return part;
}

/** Flat neighbours joined into one plate as long as its outline stays convex. */
function plates({ points, tris }: Mesh): number[][] {
	const normal = (ring: readonly number[]): V => {
		let n: V = [0, 0, 0];
		const a = points[ring[0]!]!;
		for (let i = 1; i + 1 < ring.length; i++)
			n = along(n, cross(sub(points[ring[i]!]!, a), sub(points[ring[i + 1]!]!, a)), 1);
		return along([0, 0, 0], n, 1 / (len(n) || 1));
	};
	const rings: (number[] | null)[] = tris.map((t) => [...t]);
	const edges = new Map<string, number>();
	const own = (i: number) =>
		rings[i]!.forEach((a, k, r) => edges.set(`${a},${r[(k + 1) % r.length]!}`, i));
	rings.forEach((_, i) => own(i));
	/** Convex, and flat to 2 cm, seen along `n`. */
	const good = (ring: readonly number[], n: V) =>
		ring.every((b, k) => {
			const [a, c] = [ring.at(k - 1)!, ring[(k + 1) % ring.length]!].map((i) => points[i]!) as [
				V,
				V
			];
			const p = points[b]!;
			const [u, w] = [sub(p, a), sub(c, p)];
			return (
				dot(cross(u, w), n) > -1e-3 * len(u) * len(w) &&
				Math.abs(dot(n, sub(p, points[ring[0]!]!))) < 0.02
			);
		});
	for (let again = true; again;) {
		again = false;
		for (let i = 0; i < rings.length; i++) {
			const ring = rings[i];
			if (!ring) continue;
			for (let k = 0; k < ring.length; k++) {
				const [a, b] = [ring[k]!, ring[(k + 1) % ring.length]!];
				const j = edges.get(`${b},${a}`);
				const other = j === undefined || j === i ? null : rings[j];
				if (!other || ring.length + other.length > 10) continue;
				const n = normal(ring);
				if (dot(n, normal(other)) < 0.9999) continue;
				// This ring from b round to a, then the other's own corners between them.
				const from = other.indexOf(a);
				if (other[(from - 1 + other.length) % other.length] !== b) continue;
				const mine = [...ring.slice(k + 1), ...ring.slice(0, k + 1)];
				const theirs = [...other.slice(from + 1), ...other.slice(0, from + 1)].slice(0, -2);
				const joined = [...mine, ...theirs];
				if (new Set(joined).size !== joined.length || !good(joined, n)) continue;
				rings[i] = joined;
				rings[j!] = null;
				own(i);
				again = true;
				break;
			}
		}
	}
	return rings.filter((r): r is number[] => r !== null && len(normal(r)) > 0.5);
}

/** The corners in use, renumbered in the order the plates meet them. */
function compact(points: readonly V[], rings: readonly number[][]): HullMesh {
	const ids = new Map<number, number>();
	const used: V[] = [];
	return {
		points: used,
		plates: rings.map((ring) =>
			ring.map((i) => {
				let id = ids.get(i);
				if (id === undefined) {
					id = used.push(points[i]!) - 1;
					ids.set(i, id);
				}
				return id;
			})
		)
	};
}

await MeshoptSimplifier.ready;
const drawn = await hullTriangles();
const air = openAir(drawn);
const visible = weld(
	drawn.filter((t) => {
		let open = false;
		eachPoint(t, 2, (p) => (open ||= seen(air, p)));
		return open;
	})
);
const simple: Mesh = { points: visible.points, tris: [] };
for (const part of parts(visible)) simple.tris.push(...simplified(visible.points, part));
const hull = compact(simple.points, plates(simple));
const source =
	`/** Generated by tools/assets/hullFit.ts (#2878), ${hull.plates.length} plates: do not edit. Read by hullCode.ts. */\n` +
	`export const SDF1B_HULL =\n\t'${encodeHull(hull)}';\n`;
await writeFile(OUT, await format(source, { ...(await resolveConfig(OUT)), filepath: OUT }));
console.log(
	`hullFit: ${drawn.length} triangles, ${visible.tris.length} seen, ` +
		`${simple.tris.length} simplified, ${hull.plates.length} plates, ${hull.points.length} corners, ${source.length} bytes`
);
