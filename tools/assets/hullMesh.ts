// The SDF-1's visible hull as triangles, to fit collision boxes to (hullFit.ts)
// and to test them against (hullFit.test.ts), #2878. Read from the shipped
// blob, so neither needs the private source. Everything is in the frame of
// core/collision/sdf1b.ts: canon metres, the ship's root at (-350, 0, 0).
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { unseal } from '../../src/core/sealed';
import { NEW_SDF1_ID, SDF1_POSITION, SDF1_SCALE } from '../../src/core/sdf1';

export type V = [number, number, number];
export type Tri = [V, V, V];

export const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V, b: V): V => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0]
];
export const len = (a: V): number => Math.hypot(a[0], a[1], a[2]);
/** a + b s + c t */
export const along = (a: V, b: V, s: number, c: V = [0, 0, 0], t = 0): V => [
	a[0] + b[0] * s + c[0] * t,
	a[1] + b[1] * s + c[1] * t,
	a[2] + b[2] * s + c[2] * t
];

/** Every triangle of the ship as it is drawn (the loader shows glTF x as -x). */
export async function hullTriangles(): Promise<Tri[]> {
	const file = resolve(import.meta.dirname, `../../public/assets/sealed/${NEW_SDF1_ID}/model.bin`);
	const io = new NodeIO()
		.registerExtensions(ALL_EXTENSIONS)
		.registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });
	const doc = await io.readBinary(await unseal(new Uint8Array(await readFile(file)), NEW_SDF1_ID));
	const rootX = SDF1_POSITION.x / SDF1_SCALE;
	const out: Tri[] = [];
	for (const mesh of doc.getRoot().listMeshes())
		for (const prim of mesh.listPrimitives()) {
			const pos = prim.getAttribute('POSITION')!;
			const idx = prim.getIndices()!;
			const at = (k: number): V => {
				const v = pos.getElement(idx.getScalar(k), [0, 0, 0]);
				return [rootX - v[0]!, v[1]!, v[2]!];
			};
			for (let i = 0; i + 2 < idx.getCount(); i += 3) out.push([at(i), at(i + 1), at(i + 2)]);
		}
	return out;
}

/** The distance from a point to a line between two others. */
function toLine(p: V, a: V, b: V): number {
	const e = sub(b, a);
	const t = dot(sub(p, a), e) / (dot(e, e) || 1);
	return len(sub(p, along(a, e, Math.max(0, Math.min(1, t)))));
}

/** The distance from a point to a triangle (Ericson, Real-Time Collision Detection 5.1.5). */
export function toTriangle(p: V, [a, b, c]: Tri): number {
	const ab = sub(b, a);
	const ac = sub(c, a);
	const n = cross(ab, ac);
	const l = len(n);
	// A sliver has no plane to speak of, and rounding would put it anywhere: its edges are all of it.
	if (l < 1e-3 * Math.max(dot(ab, ab), dot(ac, ac)))
		return Math.min(toLine(p, a, b), toLine(p, b, c), toLine(p, c, a));
	const ap = sub(p, a);
	const d1 = dot(ab, ap);
	const d2 = dot(ac, ap);
	if (d1 <= 0 && d2 <= 0) return len(ap);
	const bp = sub(p, b);
	const d3 = dot(ab, bp);
	const d4 = dot(ac, bp);
	if (d3 >= 0 && d4 <= d3) return len(bp);
	const vc = d1 * d4 - d3 * d2;
	if (vc <= 0 && d1 >= 0 && d3 <= 0) return len(along(ap, ab, -d1 / (d1 - d3 || 1)));
	const cp = sub(p, c);
	const d5 = dot(ab, cp);
	const d6 = dot(ac, cp);
	if (d6 >= 0 && d5 <= d6) return len(cp);
	const vb = d5 * d2 - d1 * d6;
	if (vb <= 0 && d2 >= 0 && d6 <= 0) return len(along(ap, ac, -d2 / (d2 - d6 || 1)));
	const va = d3 * d6 - d5 * d4;
	if (va <= 0 && d4 >= d3 && d5 >= d6)
		return len(along(bp, sub(c, b), -(d4 - d3) / (d4 - d3 + (d5 - d6) || 1)));
	return Math.abs(dot(ap, n)) / l;
}

/**
 * The distance from a point to the nearest triangle, or `cap` when none is
 * nearer. It stops looking at the first one within `enough`.
 */
export type Distance = (p: V, cap: number, enough?: number) => number;

/** `Distance` over `tris`, each in the cells of `cell` metres it passes through. */
export function distanceTo(tris: readonly Tri[], cell = 3): Distance {
	const grid = new Map<number, number[]>();
	const key = (x: number, y: number, z: number) =>
		((x + 1024) * 2048 + (y + 1024)) * 2048 + (z + 1024);
	const c = (v: number) => Math.floor(v / cell);
	const reach = (cell * Math.sqrt(3)) / 2 + 1e-6;
	tris.forEach((t, i) => {
		const lo = [0, 1, 2].map((a) => c(Math.min(t[0][a]!, t[1][a]!, t[2][a]!)));
		const hi = [0, 1, 2].map((a) => c(Math.max(t[0][a]!, t[1][a]!, t[2][a]!)));
		for (let x = lo[0]!; x <= hi[0]!; x++)
			for (let y = lo[1]!; y <= hi[1]!; y++)
				for (let z = lo[2]!; z <= hi[2]!; z++) {
					const middle: V = [(x + 0.5) * cell, (y + 0.5) * cell, (z + 0.5) * cell];
					if (toTriangle(middle, t) > reach) continue;
					const list = grid.get(key(x, y, z));
					if (list) list.push(i);
					else grid.set(key(x, y, z), [i]);
				}
	});
	return (p, cap, enough = 0) => {
		let best = cap;
		const [x1, y1, z1] = [c(p[0] + cap), c(p[1] + cap), c(p[2] + cap)];
		for (let x = c(p[0] - cap); x <= x1; x++)
			for (let y = c(p[1] - cap); y <= y1; y++)
				for (let z = c(p[2] - cap); z <= z1; z++) {
					const list = grid.get(key(x, y, z));
					if (!list) continue;
					for (const i of list) {
						const d = toTriangle(p, tris[i]!);
						if (d < best) best = d;
						if (best <= enough) return best;
					}
				}
		return best;
	};
}

const CELL = 2;
/** What a cell of the ship holds: solid (no open air reaches it), some hull, or open air. */
export const SOLID = 0;
export const SKIN = 1;
export const AIR = 2;

/** Which cells the open air outside reaches: a flood from the corner, stopped by the hull. */
export function openAir(tris: readonly Tri[]): (p: V) => number {
	const lo: V = [Infinity, Infinity, Infinity];
	const hi: V = [-Infinity, -Infinity, -Infinity];
	for (const t of tris)
		for (const v of t)
			for (let a = 0; a < 3; a++) {
				lo[a] = Math.min(lo[a]!, v[a]!);
				hi[a] = Math.max(hi[a]!, v[a]!);
			}
	// Two cells of margin all round, so the flood's index never wraps into hull.
	const o = lo.map((v) => v - 2 * CELL);
	const [nx, ny, nz] = [0, 1, 2].map((a) => Math.ceil((hi[a]! - o[a]!) / CELL) + 2) as V;
	const cells = new Uint8Array(nx * ny * nz);
	const index = (p: V) =>
		Math.floor((p[0] - o[0]!) / CELL) +
		nx * (Math.floor((p[1] - o[1]!) / CELL) + ny * Math.floor((p[2] - o[2]!) / CELL));
	for (const t of tris) eachPoint(t, CELL * 0.4, (p) => void (cells[index(p)] = SKIN));
	const stack = new Int32Array(cells.length);
	let top = 1;
	cells[0] = AIR;
	const steps = [1, -1, nx, -nx, nx * ny, -nx * ny];
	while (top) {
		const at = stack[--top]!;
		for (const s of steps)
			if (cells[at + s] === SOLID) {
				cells[at + s] = AIR;
				stack[top++] = at + s;
			}
	}
	return (p) => {
		for (let a = 0; a < 3; a++) {
			const k = Math.floor((p[a]! - o[a]!) / CELL);
			if (k < 0 || k >= [nx, ny, nz][a]!) return AIR;
		}
		return cells[index(p)]!;
	};
}

/** Points over a triangle no more than `step` apart, its corners included. */
export function eachPoint([a, b, c]: Tri, step: number, visit: (p: V) => void): void {
	const u = sub(b, a);
	const v = sub(c, a);
	const n = Math.ceil(Math.max(len(u), len(v), len(sub(c, b))) / step) || 1;
	for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) visit(along(a, u, i / n, v, j / n));
}

/** Whether open air touches `p`: some cell round its own is air. */
export function seen(air: (p: V) => number, p: V): boolean {
	for (let x = -1; x <= 1; x++)
		for (let y = -1; y <= 1; y++)
			for (let z = -1; z <= 1; z++)
				if (air([p[0] + x * CELL, p[1] + y * CELL, p[2] + z * CELL]) === AIR) return true;
	return false;
}
