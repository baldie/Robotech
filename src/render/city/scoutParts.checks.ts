// Whether an Invid Scout's pieces pass through each other as it moves (#3176) or
// come apart (#3226), and whether it stands on its feet (#3186): its skinned
// triangles, wherever its joints have put them.
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { ScoutJoint, ScoutModel } from './scoutModel';

/** Pieces jointed to each other sit in each other's sockets. The shell is none of them: a leg stays out of it. */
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

/** Printed pieces glued to the one a joint is named for, and that joint. */
const GLUED: Readonly<Record<string, string>> = {
	Shell: 'Body',
	Engine: 'Body',
	Pad: 'Claw',
	Heel: 'Shin'
};
/** Columns of the paint sheet, eight across (`COLORS` in tools/assets/blender/invid_scout.py). */
const PAINT = { red: 0, salmon: 2, grey: 3 } as const;

const named = new WeakMap<AbstractMesh, string[]>();
/** The piece each triangle is of: its joint's name, or a `GLUED` one's, by its paint and what it is joined to. */
function piecesOf(mesh: AbstractMesh): string[] {
	const known = named.get(mesh);
	if (known) return known;
	const at = mesh.getVerticesData(VertexBuffer.PositionKind)!;
	const uv = mesh.getVerticesData(VertexBuffer.UVKind)!;
	const by = mesh.getVerticesData(VertexBuffer.MatricesIndicesKind)!;
	const index = mesh.getIndices()!;
	const out: string[] = [];
	// Its body and its engine are one paint, so by which hang together.
	const lump = new Map<string, string>();
	const top = (k: string): string => {
		let up = k;
		while (lump.get(up)! !== up) up = lump.get(up)!;
		lump.set(k, up);
		return up;
	};
	const place = (i: number) => [0, 1, 2].map((a) => Math.round(at[i * 3 + a]! * 2000)).join();
	const under: number[] = [];
	for (let t = 0; t < index.length; t += 3) {
		const [joint, side] = mesh.skeleton!.bones[by[index[t]! * 4]!]!.name.split('.') as [
			string,
			string?
		];
		const paint = Math.floor(uv[index[t]! * 2]! * 8);
		let piece = joint;
		if (joint === 'Body' && paint === PAINT.red) piece = 'Shell';
		else if (joint === 'Claw' && paint === PAINT.salmon) piece = 'Pad';
		else if (joint === 'Shin' && paint === PAINT.grey) piece = 'Heel';
		out.push(side ? `${piece}.${side}` : piece);
		if (piece !== 'Body') continue;
		under.push(t);
		const corners = [0, 1, 2].map((k) => place(index[t + k]!));
		for (const c of corners) if (!lump.has(c)) lump.set(c, c);
		for (const c of corners) lump.set(top(c), top(corners[0]!));
	}
	// The engine is the one that reaches furthest back.
	const z = (t: number) => at[index[t]! * 3 + 2]!;
	const last = under.reduce((a, b) => (z(b) < z(a) ? b : a), under[0]!);
	for (const t of under)
		if (top(place(index[t]!)) === top(place(index[last]!))) out[t / 3] = 'Engine';
	named.set(mesh, out);
	return out;
}

/** Every piece's triangles where they are drawn. */
function partsOf(model: ScoutModel): Map<string, Part> {
	const all = new Map<string, number[]>();
	for (const mesh of model.meshes) {
		mesh.computeWorldMatrix(true);
		mesh.skeleton!.prepare(true);
		const p = mesh.getPositionData(true)!;
		const pieces = piecesOf(mesh);
		const index = mesh.getIndices()!;
		for (let t = 0; t < index.length; t += 3) {
			const name = pieces[t / 3]!;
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
			const glued = (GLUED[ja!] ?? ja) === (GLUED[jb!] ?? jb);
			if ((glued || JOINTED.includes(`${ja} ${jb}`)) && (sa === sb || !sa || !sb)) continue;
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

/** Every two pieces that touch on the print, and how far apart their nearest faces may be (m). */
const TOUCH: readonly (readonly [string, string, number])[] = [
	['Shell', 'Body', 0.01],
	['Engine', 'Shell', 0.01],
	['Eye', 'Body', 0.01],
	['Pad', 'Claw', 0.01],
	['Thumb', 'Claw', 0.01],
	['Heel', 'Shin', 0.01],
	['Foot', 'Shin', 0.01],
	['Knee', 'Thigh', 0.01],
	['Shin', 'Knee', 0.01],
	// Balls, with room to turn in their sockets.
	['Arm', 'Body', 0.03],
	['Claw', 'Arm', 0.03],
	['Thigh', 'Body', 0.03]
];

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
function* near(p: Part, q: Part, reach: number): Generator<readonly [number, number, number]> {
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

/** The pieces that should touch and do not, as `Shell Body`: daylight between them. */
export function gaps(model: ScoutModel): string[] {
	const parts = partsOf(model);
	return TOUCH.flatMap(([a, b, reach]) =>
		(parts.has(a) ? [''] : ['.L', '.R']).flatMap((side) => {
			const [p, q] = [parts.get(a + side), parts.get(b + side) ?? parts.get(b)];
			if (!p || !q) return [`no ${a}${side} or ${b}`];
			const met = !near(p, q, reach).next().done || !near(q, p, reach).next().done;
			return met ? [] : [`${a}${side} ${b}`];
		})
	);
}

/**
 * How much of `b`, side to side and front to back, has `a` lying on it (within 1 cm): 1 is
 * from end to end. A piece tipped up off another still touches it, but only at one end.
 */
export function seated(model: ScoutModel, a: string, b: string): { across: number; along: number } {
	const parts = partsOf(model);
	const [p, q] = [parts.get(a)!, parts.get(b)!];
	const spots = [...near(p, q, 0.01), ...near(q, p, 0.01)].flat();
	const on = boxOf(spots, 0, spots.length);
	const share = (k: number) => Math.max(0, on[k + 3]! - on[k]!) / (q.box[k + 3]! - q.box[k]!);
	return { across: share(0), along: share(2) };
}

/** The two ends of a foot on the ground: where each now is, and how far its whole piece is off the ground (m). */
export interface Sole {
	readonly toe: Vector3;
	readonly heel: Vector3;
	readonly toeOff: number;
	readonly heelOff: number;
}

/** Reads `model`'s soles, by the corners that touch the ground as it stands: call it standing. */
export function solesOf(model: ScoutModel): (side: 'L' | 'R') => Sole {
	const mesh = model.meshes.find((m) => m !== model.eye)!;
	const drawn = () => {
		model.root.computeWorldMatrix(true);
		for (const n of model.root.getChildTransformNodes(false)) n.computeWorldMatrix(true);
		mesh.computeWorldMatrix(true);
		mesh.skeleton!.prepare(true);
		const p = mesh.getPositionData(true)!;
		const to = mesh.getWorldMatrix();
		return (i: number) => Vector3.TransformCoordinates(Vector3.FromArray(p, i * 3), to);
	};
	const by = mesh.getVerticesData(VertexBuffer.MatricesIndicesKind)!;
	const held = (joint: string) => {
		const bone = mesh.skeleton!.bones.findIndex((b) => b.name === joint);
		return [...Array(by.length / 4).keys()].filter((i) => by[i * 4] === bone);
	};
	const stood = drawn();
	const ends = (side: 'L' | 'R') =>
		(['Foot', 'Shin'] as const).map((piece) => {
			const all = held(`${piece}.${side}`);
			const low = all.reduce((a, b) => (stood(b).y < stood(a).y ? b : a));
			return { all, low };
		});
	const feet = { L: ends('L'), R: ends('R') };
	return (side) => {
		const at = drawn();
		const [toe, heel] = feet[side].map(({ all, low }) => ({
			at: at(low),
			off: Math.min(...all.map((i) => at(i).y))
		}));
		return { toe: toe!.at, heel: heel!.at, toeOff: toe!.off, heelOff: heel!.off };
	};
}

/** How far off the ground the lowest of what `joint` holds is drawn (m). */
export function lowestOf(model: ScoutModel, joint: ScoutJoint): number {
	return partsOf(model).get(joint)!.box[1];
}
