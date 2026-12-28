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

/** `seen` hears where edges of triangle `s` go through triangle `t`: run for every pair near each other, so it makes nothing. */
function crossings(
	p: readonly number[],
	s: number,
	q: readonly number[],
	t: number,
	seen: (x: number, y: number, z: number) => void
): void {
	const [ax, ay, az] = [q[t]!, q[t + 1]!, q[t + 2]!];
	const [ux, uy, uz] = [q[t + 3]! - ax, q[t + 4]! - ay, q[t + 5]! - az];
	const [vx, vy, vz] = [q[t + 6]! - ax, q[t + 7]! - ay, q[t + 8]! - az];
	for (let k = 0; k < 9; k += 3) {
		const i = s + k;
		const j = s + ((k + 3) % 9);
		const dx = p[j]! - p[i]!;
		const dy = p[j + 1]! - p[i + 1]!;
		const dz = p[j + 2]! - p[i + 2]!;
		const hx = dy * vz - dz * vy;
		const hy = dz * vx - dx * vz;
		const hz = dx * vy - dy * vx;
		const det = ux * hx + uy * hy + uz * hz;
		if (Math.abs(det) < 1e-14) continue;
		const sx = p[i]! - ax;
		const sy = p[i + 1]! - ay;
		const sz = p[i + 2]! - az;
		const u = (sx * hx + sy * hy + sz * hz) / det;
		if (u < 0 || u > 1) continue;
		const cx = sy * uz - sz * uy;
		const cy = sz * ux - sx * uz;
		const cz = sx * uy - sy * ux;
		const v = (dx * cx + dy * cy + dz * cz) / det;
		if (v < 0 || u + v > 1) continue;
		const w = (vx * cx + vy * cy + vz * cz) / det;
		if (w >= 0 && w <= 1) seen(p[i]! + w * dx, p[i + 1]! + w * dy, p[i + 2]! + w * dz);
	}
}
/** Whether an edge of triangle `s` goes through triangle `t`. */
export function pierces(p: readonly number[], s: number, q: readonly number[], t: number): boolean {
	let through = false;
	crossings(p, s, q, t, () => (through = true));
	return through;
}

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

/** What never changes of a mesh as it moves. */
interface Skin {
	readonly named: Named;
	readonly rest: ArrayLike<number>;
	readonly bones: ArrayLike<number>;
	readonly weights: ArrayLike<number>;
	/** Each piece's corners, three a triangle, as vertices. */
	readonly corners: ReadonlyMap<string, readonly number[]>;
}
const skins = new WeakMap<AbstractMesh, Skin>();
function skinOf(mesh: AbstractMesh, named: Named): Skin {
	const had = skins.get(mesh);
	if (had?.named === named) return had;
	if (mesh.numBoneInfluencers > 4) throw new Error(`${mesh.name} has over four bones a vertex`);
	const bones = mesh.getVerticesData(VertexBuffer.MatricesIndicesKind)!;
	const index = mesh.getIndices()!;
	const names = mesh.skeleton!.bones.map((b) => named(b.name, mesh));
	const corners = new Map<string, number[]>();
	for (let t = 0; t < index.length; t += 3) {
		const name = names[bones[index[t]! * 4]!]!;
		if (!corners.has(name)) corners.set(name, []);
		corners.get(name)!.push(index[t]!, index[t + 1]!, index[t + 2]!);
	}
	const skin: Skin = {
		named,
		rest: mesh.getVerticesData(VertexBuffer.PositionKind)!,
		bones,
		weights: mesh.getVerticesData(VertexBuffer.MatricesWeightsKind)!,
		corners
	};
	skins.set(mesh, skin);
	return skin;
}

/** A piece where it stood when it was asked for, worked out only as far as it is looked at. */
class Stood implements Part {
	#at: number[] | undefined;
	#boxes: Box[] | undefined;
	#box: Box | undefined;
	/** The meshes it is in, and where their bones were. */
	readonly from: { skin: Skin; corners: readonly number[]; moved: ArrayLike<number> }[] = [];
	/** As `getPositionData(true)` has it, for its own corners alone. */
	get at(): number[] {
		if (this.#at) return this.#at;
		const at: number[] = [];
		for (const { skin, corners, moved } of this.from)
			for (const v of corners) {
				const x = skin.rest[3 * v]!;
				const y = skin.rest[3 * v + 1]!;
				const z = skin.rest[3 * v + 2]!;
				let [ox, oy, oz] = [0, 0, 0];
				for (let k = 4 * v; k < 4 * v + 4; k++) {
					const w = skin.weights[k]!;
					if (!(w > 0)) continue;
					const m = 16 * skin.bones[k]!;
					ox += w * (x * moved[m]! + y * moved[m + 4]! + z * moved[m + 8]! + moved[m + 12]!);
					oy += w * (x * moved[m + 1]! + y * moved[m + 5]! + z * moved[m + 9]! + moved[m + 13]!);
					oz += w * (x * moved[m + 2]! + y * moved[m + 6]! + z * moved[m + 10]! + moved[m + 14]!);
				}
				at.push(ox, oy, oz);
			}
		return (this.#at = at);
	}
	get boxes(): Box[] {
		if (this.#boxes) return this.#boxes;
		const boxes: Box[] = [];
		for (let t = 0; t < this.at.length; t += 9) boxes.push(boxOf(this.at, t, t + 9));
		return (this.#boxes = boxes);
	}
	get box(): Box {
		return (this.#box ??= boxOf(this.at, 0, this.at.length));
	}
}

/** Every piece's triangles where they are drawn, by name: its joint's, or as `named` says. */
export function partsOf(meshes: Meshes, named: Named = byJoint): Map<string, Part> {
	const all = new Map<string, Stood>();
	for (const mesh of meshes) {
		mesh.computeWorldMatrix(true);
		mesh.skeleton!.prepare(true);
		const skin = skinOf(mesh, named);
		// A copy: it stays as it is when the model moves on.
		const moved = mesh.skeleton!.getTransformMatrices(mesh).slice();
		for (const [name, corners] of skin.corners) {
			if (!all.has(name)) all.set(name, new Stood());
			all.get(name)!.from.push({ skin, corners, moved });
		}
	}
	return all;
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

/** The triangles of `p` whose boxes meet `box`. */
function reaching(p: Part, box: Box): number[] {
	const out: number[] = [];
	for (let t = 0; t < p.boxes.length; t++) if (meet(p.boxes[t]!, box)) out.push(t);
	return out;
}

/** The pairs of pieces that pass through each other (`all`: them, if already measured), as `Fore.L Gun.L 0.31`: the last how far from their joint, if they share one. */
export function clashes(
	meshes: Meshes,
	meetings: readonly Meeting[],
	named: Named = byJoint,
	all: ReadonlyMap<string, Part> = partsOf(meshes, named)
): string[] {
	const parts = [...all].sort(([a], [b]) => (a < b ? -1 : 1));
	const joints = jointsOf(meshes);
	const out: string[] = [];
	parts.forEach(([a, p], n) => {
		for (const [b, q] of parts.slice(n + 1)) {
			if (!meet(p.box, q.box)) continue;
			const by = meetings.find((m) => m.pieces.includes(a) && m.pieces.includes(b));
			const at = by && joints.get(by.joint);
			const socket = at ? by.socket : -1;
			// Only the triangles of each that reach the other can meet.
			const [mine, near] = [reaching(p, q.box), reaching(q, p.box)];
			if (!mine.length || !near.length) continue;
			// Along x, so that each of `mine` stops at the first past it.
			near.sort((a, b) => q.boxes[a]![0] - q.boxes[b]![0]);
			let far = -1;
			const seen = (x: number, y: number, z: number) => {
				const off = at ? Math.hypot(x - at[0], y - at[1], z - at[2]) : 0;
				if (off > socket) far = Math.max(far, off);
			};
			for (const s of mine) {
				if (far >= 0 && !at) break;
				const box = p.boxes[s]!;
				for (const t of near) {
					const other = q.boxes[t]!;
					if (other[0] > box[3]) break;
					if (!meet(box, other)) continue;
					crossings(p.at, 9 * s, q.at, 9 * t, seen);
					crossings(q.at, 9 * t, p.at, 9 * s, seen);
				}
			}
			if (far >= 0) out.push(at ? `${a} ${b} ${far.toFixed(2)}` : `${a} ${b}`);
		}
	});
	return out;
}

/** The pieces that should touch and do not (`all` as for `clashes`), as `Arm.L Body`: daylight between them. */
export function gaps(
	meshes: Meshes,
	meetings: readonly Meeting[],
	named: Named = byJoint,
	all: ReadonlyMap<string, Part> = partsOf(meshes, named)
): string[] {
	return meetings.flatMap(({ pieces: [a, b], gap }) => {
		const [p, q] = [all.get(a), all.get(b)];
		if (!p || !q) return [`no ${p ? b : a}`];
		if (gap === Infinity) return [];
		return !near(p, q, gap).next().done || !near(q, p, gap).next().done ? [] : [`${a} ${b}`];
	});
}
