// Whether an Invid Scout's pieces pass through each other as it moves (#3176):
// its skinned triangles, piece against piece, wherever its joints have put them.
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import type { ScoutModel } from './scoutModel';

/** Pieces jointed to each other sit in each other's sockets. */
const JOINTED = [
	'Arm Body',
	'Arm Claw',
	'Body Eye',
	'Body Thigh',
	'Claw Thumb',
	'Foot Shin',
	'Knee Shin',
	'Knee Thigh',
	'Shin Thigh'
];

type Box = readonly [number, number, number, number, number, number];
interface Part {
	/** Nine numbers a triangle. */
	readonly at: number[];
	readonly boxes: Box[];
	readonly box: Box;
}

function boxOf(at: ArrayLike<number>, from: number, to: number): Box {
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
const meet = (a: Box, b: Box) =>
	a[0] <= b[3] && b[0] <= a[3] && a[1] <= b[4] && b[1] <= a[4] && a[2] <= b[5] && b[2] <= a[5];

/** Every piece's triangles where they are drawn, by the joint that holds it. */
function partsOf(model: ScoutModel): Map<string, Part> {
	const all = new Map<string, number[]>();
	for (const mesh of model.meshes) {
		mesh.computeWorldMatrix(true);
		mesh.skeleton!.prepare(true);
		const p = mesh.getPositionData(true)!;
		const by = mesh.getVerticesData(VertexBuffer.MatricesIndicesKind)!;
		const index = mesh.getIndices()!;
		for (let t = 0; t < index.length; t += 3) {
			const name = mesh.skeleton!.bones[by[index[t]! * 4]!]!.name;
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

/** Whether an edge of triangle `s` goes through triangle `t`. */
function pierces(p: readonly number[], s: number, q: readonly number[], t: number): boolean {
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
		if (w >= 0 && w <= 1) return true;
	}
	return false;
}

/** The pairs of pieces that pass through each other, as `Claw.L Foot.L`. */
export function clashes(model: ScoutModel): string[] {
	const parts = [...partsOf(model)].sort(([a], [b]) => (a < b ? -1 : 1));
	const out: string[] = [];
	parts.forEach(([a, p], n) => {
		for (const [b, q] of parts.slice(n + 1)) {
			const [[ja, sa], [jb, sb]] = [a.split('.'), b.split('.')];
			if (JOINTED.includes(`${ja} ${jb}`) && (sa === sb || !sa || !sb)) continue;
			if (!meet(p.box, q.box)) continue;
			const near = q.boxes.flatMap((box, t) => (meet(box, p.box) ? [t] : []));
			const hit = p.boxes.some(
				(box, s) =>
					meet(box, q.box) &&
					near.some(
						(t) =>
							meet(box, q.boxes[t]!) &&
							(pierces(p.at, 9 * s, q.at, 9 * t) || pierces(q.at, 9 * t, p.at, 9 * s))
					)
			);
			if (hit) out.push(`${a} ${b}`);
		}
	});
	return out;
}
