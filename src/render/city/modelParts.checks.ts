// Whether the pieces of a model on joints pass through each other as it moves, or come
// apart (#3246): its skinned triangles, wherever its joints have put them. For any model
// made by tools/assets/blender/printed.py; the Invid Scout's (./scoutParts.checks) is
// made of the same measures.
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';

export type Box = readonly [number, number, number, number, number, number];
export interface Part {
	/** Nine numbers a triangle. */
	readonly at: number[];
	readonly boxes: Box[];
	readonly box: Box;
}

export function boxOf(at: ArrayLike<number>, from: number, to: number): Box {
	const box: [number, number, number, number, number, number] = [
		Infinity,
		Infinity,
		Infinity,
		-Infinity,
		-Infinity,
		-Infinity
	];
	for (let i = from; i < to; i++) {
		const a = (i - from) % 3;
		box[a] = Math.min(box[a]!, at[i]!);
		box[a + 3] = Math.max(box[a + 3]!, at[i]!);
	}
	return box;
}
export const meet = (a: Box, b: Box) =>
	a[0] <= b[3] && b[0] <= a[3] && a[1] <= b[4] && b[1] <= a[4] && a[2] <= b[5] && b[2] <= a[5];

/** Where edges of triangle `s` go through triangle `t`. */
function* crossings(
	p: readonly number[],
	s: number,
	q: readonly number[],
	t: number
): Generator<readonly [number, number, number]> {
	const e1 = [0, 1, 2].map((a) => q[t + 3 + a]! - q[t + a]!) as [number, number, number];
	const e2 = [0, 1, 2].map((a) => q[t + 6 + a]! - q[t + a]!) as [number, number, number];
	for (let k = 0; k < 3; k++) {
		const [i, j] = [s + 3 * k, s + 3 * ((k + 1) % 3)];
		const [dx, dy, dz] = [p[j]! - p[i]!, p[j + 1]! - p[i + 1]!, p[j + 2]! - p[i + 2]!];
		const hx = dy * e2[2] - dz * e2[1];
		const hy = dz * e2[0] - dx * e2[2];
		const hz = dx * e2[1] - dy * e2[0];
		const det = e1[0] * hx + e1[1] * hy + e1[2] * hz;
		if (Math.abs(det) < 1e-14) continue;
		const [sx, sy, sz] = [p[i]! - q[t]!, p[i + 1]! - q[t + 1]!, p[i + 2]! - q[t + 2]!];
		const u = (sx * hx + sy * hy + sz * hz) / det;
		if (u < 0 || u > 1) continue;
		const cx = sy * e1[2] - sz * e1[1];
		const cy = sz * e1[0] - sx * e1[2];
		const cz = sx * e1[1] - sy * e1[0];
		const v = (dx * cx + dy * cy + dz * cz) / det;
		if (v < 0 || u + v > 1) continue;
		const w = (e2[0] * cx + e2[1] * cy + e2[2] * cz) / det;
		if (w >= 0 && w <= 1) yield [p[i]! + w * dx, p[i + 1]! + w * dy, p[i + 2]! + w * dz];
	}
}
/** Whether an edge of triangle `s` goes through triangle `t`. */
export const pierces = (p: readonly number[], s: number, q: readonly number[], t: number) =>
	!crossings(p, s, q, t).next().done;

/** How far point (`x`, `y`, `z`) is from triangle `t` of `q`, squared. */
function toTriangle(x: number, y: number, z: number, q: readonly number[], t: number): number {
	const [ax, ay, az] = [q[t]!, q[t + 1]!, q[t + 2]!];
	const [ux, uy, uz] = [q[t + 3]! - ax, q[t + 4]! - ay, q[t + 5]! - az];
	const [vx, vy, vz] = [q[t + 6]! - ax, q[t + 7]! - ay, q[t + 8]! - az];
	const [px, py, pz] = [x - ax, y - ay, z - az];
	const uu = ux * ux + uy * uy + uz * uz;
	const uv = ux * vx + uy * vy + uz * vz;
	const vv = vx * vx + vy * vy + vz * vz;
	const pu = px * ux + py * uy + pz * uz;
	const pv = px * vx + py * vy + pz * vz;
	const far = (a: number, b: number) =>
		(px - a * ux - b * vx) ** 2 + (py - a * uy - b * vy) ** 2 + (pz - a * uz - b * vz) ** 2;
	const det = uu * vv - uv * uv;
	if (det > 1e-16) {
		const a = (pu * vv - pv * uv) / det;
		const b = (pv * uu - pu * uv) / det;
		if (a >= 0 && b >= 0 && a + b <= 1) return far(a, b);
	}
	const clamp = (v: number) => (v > 0 ? Math.min(1, v) : 0);
	const a = clamp(pu / (uu || 1));
	const b = clamp(pv / (vv || 1));
	const c = clamp((uu - uv - pu + pv) / (uu - 2 * uv + vv || 1));
	return Math.min(far(a, 0), far(0, b), far(1 - c, c));
}

/** Where `p` is within `reach` of `q` (m): its corners, and the middles of its faces and edges. */
export function* near(
	p: Part,
	q: Part,
	reach: number
): Generator<readonly [number, number, number]> {
	const wide = (b: Box): Box => [
		b[0] - reach,
		b[1] - reach,
		b[2] - reach,
		b[3] + reach,
		b[4] + reach,
		b[5] + reach
	];
	const zone = wide(p.box);
	const faces = q.boxes.flatMap((b, t) => (meet(b, zone) ? [{ t: 9 * t, box: wide(b) }] : []));
	const all = wide(q.box);
	for (let s = 0; s < p.at.length; s += 9) {
		if (!meet(p.boxes[s / 9]!, all)) continue;
		const own = (i: number) => [p.at[s + i]!, p.at[s + i + 1]!, p.at[s + i + 2]!] as const;
		const [a, b, c] = [own(0), own(3), own(6)];
		const mid = (...of: (readonly [number, number, number])[]) =>
			[0, 1, 2].map((k) => of.reduce((sum, o) => sum + o[k]!, 0) / of.length) as [
				number,
				number,
				number
			];
		for (const at of [a, b, c, mid(a, b), mid(b, c), mid(c, a), mid(a, b, c)]) {
			const [x, y, z] = at;
			const spot: Box = [x, y, z, x, y, z];
			if (faces.some((f) => meet(f.box, spot) && toTriangle(x, y, z, q.at, f.t) <= reach * reach))
				yield at;
		}
	}
}

/**
 * Two pieces that meet at a joint: they must touch, their nearest faces within `gap` (m),
 * and may pass through each other only within `socket` (m) of the joint that turns there.
 * A `gap` of Infinity is for two that need not touch.
 */
export interface Meeting {
	readonly pieces: readonly [string, string];
	readonly joint: string;
	readonly gap: number;
	readonly socket: number;
}

type Meshes = readonly AbstractMesh[];
type Named = (joint: string, mesh: AbstractMesh) => string;
const byJoint: Named = (joint) => joint;

/** Every piece's triangles where they are drawn, by name: its joint's, or as `named` says. */
export function partsOf(meshes: Meshes, named: Named = byJoint): Map<string, Part> {
	const all = new Map<string, number[]>();
	for (const mesh of meshes) {
		mesh.computeWorldMatrix(true);
		mesh.skeleton!.prepare(true);
		const p = mesh.getPositionData(true)!;
		const by = mesh.getVerticesData(VertexBuffer.MatricesIndicesKind)!;
		const index = mesh.getIndices()!;
		const names = mesh.skeleton!.bones.map((b) => named(b.name, mesh));
		for (let t = 0; t < index.length; t += 3) {
			const name = names[by[index[t]! * 4]!]!;
			if (!all.has(name)) all.set(name, []);
			const at = all.get(name)!;
			for (let k = 0; k < 3; k++) for (let a = 0; a < 3; a++) at.push(p[index[t + k]! * 3 + a]!);
		}
	}
	return new Map(
		[...all].map(([name, at]) => {
			const boxes: Box[] = [];
			for (let t = 0; t < at.length; t += 9) boxes.push(boxOf(at, t, t + 9));
			return [name, { at, boxes, box: boxOf(at, 0, at.length) }];
		})
	);
}

/** Where each joint now is, in the frame its pieces are measured in. */
function jointsOf(meshes: Meshes): Map<string, readonly [number, number, number]> {
	const own = meshes[0]!.getWorldMatrix().clone().invert();
	return new Map(
		meshes[0]!.skeleton!.bones.map((b) => {
			const node = b.getTransformNode()!;
			const m = node.computeWorldMatrix(true).multiply(own).m;
			return [b.name, [m[12]!, m[13]!, m[14]!]] as const;
		})
	);
}

/** The pairs of pieces that pass through each other, as `Fore.L Gun.L 0.31`: the last how far from their joint, if they share one. */
export function clashes(
	meshes: Meshes,
	meetings: readonly Meeting[],
	named: Named = byJoint
): string[] {
	const parts = [...partsOf(meshes, named)].sort(([a], [b]) => (a < b ? -1 : 1));
	const joints = jointsOf(meshes);
	const out: string[] = [];
	parts.forEach(([a, p], n) => {
		for (const [b, q] of parts.slice(n + 1)) {
			if (!meet(p.box, q.box)) continue;
			const by = meetings.find((m) => m.pieces.includes(a) && m.pieces.includes(b));
			const at = by && joints.get(by.joint);
			const socket = at ? by.socket : -1;
			const near = q.boxes.flatMap((box, t) => (meet(box, p.box) ? [t] : []));
			let far = -1;
			const seen = ([x, y, z]: readonly [number, number, number]) => {
				const off = at ? Math.hypot(x - at[0], y - at[1], z - at[2]) : 0;
				if (off > socket) far = Math.max(far, off);
			};
			p.boxes.forEach((box, s) => {
				if ((far >= 0 && !at) || !meet(box, q.box)) return;
				for (const t of near) {
					if (!meet(box, q.boxes[t]!)) continue;
					for (const spot of crossings(p.at, 9 * s, q.at, 9 * t)) seen(spot);
					for (const spot of crossings(q.at, 9 * t, p.at, 9 * s)) seen(spot);
				}
			});
			if (far >= 0) out.push(at ? `${a} ${b} ${far.toFixed(2)}` : `${a} ${b}`);
		}
	});
	return out;
}

/** The pieces that should touch and do not, as `Arm.L Body`: daylight between them. */
export function gaps(
	meshes: Meshes,
	meetings: readonly Meeting[],
	named: Named = byJoint
): string[] {
	const parts = partsOf(meshes, named);
	return meetings.flatMap(({ pieces: [a, b], gap }) => {
		const [p, q] = [parts.get(a), parts.get(b)];
		if (!p || !q) return [`no ${p ? b : a}`];
		if (gap === Infinity) return [];
		return !near(p, q, gap).next().done || !near(q, p, gap).next().done ? [] : [`${a} ${b}`];
	});
}
