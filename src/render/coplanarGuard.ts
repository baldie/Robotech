// The coplanar rule's guard (#1028): finds faces that lie within
// GUARD_EPSILON of another face's plane, facing the same way and overlapping
// it, where the rule (./coplanar) does not say which is in front. Those are
// the pairs that flicker as the camera moves: whichever the depth buffer
// rounds nearer wins, pixel by pixel, frame by frame.
//
// A pair is ordered when its two faces' materials sit in different layers of
// the rule (plain geometry is layer 0): the higher is pulled in front. Which
// side the eye is on cannot be read off the faces (most of these materials
// draw both sides, whatever their winding), so the guard does not check the
// higher one is the nearer; each kind's `on` list says that. Two faces of one
// material are never ordered: if they lie in one plane, one of them has to
// move. `front` and `back` in a finding are only the two names, in the order
// of the first face's normal.
//
// Opposite-facing pairs are left alone: one of the two is a back face, and
// either culled or behind a nearer front face of its own solid.
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { overlayKindOf, overlayLayer } from './coplanar';

/** Metres: faces nearer each other's plane than this must be ordered by the rule. */
export const GUARD_EPSILON = 0.4;

type V = readonly [number, number, number];

export interface GuardFace {
	/** Who drew it, for the message. */
	readonly mesh: string;
	/** Its material's overlay layer; 0 for plain geometry. Faces of one `group` are never ordered. */
	readonly layer: number;
	readonly group: string;
	readonly a: V;
	readonly b: V;
	readonly c: V;
}

export interface CoplanarFinding {
	readonly front: string;
	readonly back: string;
	/** How far apart their planes are, metres. */
	readonly gap: number;
}

/** `mesh`'s triangles in world space, each tagged with its material's layer. */
export function meshFaces(mesh: Mesh): GuardFace[] {
	const positions = mesh.getVerticesData(VertexBuffer.PositionKind);
	if (!positions) return [];
	const indices = mesh.getIndices() ?? [...Array(positions.length / 3).keys()];
	const world = mesh.computeWorldMatrix(true);
	const kind = overlayKindOf(mesh.material);
	const layer = kind ? overlayLayer(kind) : 0;
	const group =
		mesh.material?.uniqueId !== undefined
			? `material ${mesh.material.uniqueId}`
			: `mesh ${mesh.uniqueId}`;
	const at = (i: number): V => {
		const p = Vector3.TransformCoordinates(
			new Vector3(positions[3 * i]!, positions[3 * i + 1]!, positions[3 * i + 2]!),
			world
		);
		return [p.x, p.y, p.z];
	};
	const out: GuardFace[] = [];
	for (let t = 0; t + 2 < indices.length; t += 3)
		out.push({
			mesh: mesh.name,
			layer,
			group,
			a: at(indices[t]!),
			b: at(indices[t + 1]!),
			c: at(indices[t + 2]!)
		});
	return out;
}

const sub = (p: V, q: V): V => [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
const dot = (p: V, q: V) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
const cross = (p: V, q: V): V => [
	p[1] * q[2] - p[2] * q[1],
	p[2] * q[0] - p[0] * q[2],
	p[0] * q[1] - p[1] * q[0]
];
const unit = (p: V): V | null => {
	const l = Math.hypot(p[0], p[1], p[2]);
	return l > 1e-9 ? [p[0] / l, p[1] / l, p[2] / l] : null;
};

interface Prepared {
	readonly face: GuardFace;
	readonly n: V;
	readonly offset: number;
}

type P2 = readonly [number, number];

/** Whether two triangles in one plane share area, not just an edge or a corner: by more than `tol` on every axis. */
function overlaps(s: readonly P2[], t: readonly P2[], tol: number): boolean {
	for (const poly of [s, t])
		for (let i = 0; i < 3; i++) {
			const p = poly[i]!;
			const q = poly[(i + 1) % 3]!;
			const ax: P2 = [q[1] - p[1], p[0] - q[0]];
			const l = Math.hypot(ax[0], ax[1]);
			if (l < 1e-12) return false;
			const proj = (r: P2) => (r[0] * ax[0] + r[1] * ax[1]) / l;
			const a = s.map(proj);
			const b = t.map(proj);
			if (
				Math.min(Math.max(...a), Math.max(...b)) - Math.max(Math.min(...a), Math.min(...b)) <=
				tol
			)
				return false;
		}
	return true;
}

/** Every same-facing, overlapping pair within `epsilon` of each other's plane that the rule leaves unordered. */
export function unorderedCoplanar(
	faces: readonly GuardFace[],
	epsilon = GUARD_EPSILON
): CoplanarFinding[] {
	const prepared: Prepared[] = [];
	for (const face of faces) {
		const n = unit(cross(sub(face.b, face.a), sub(face.c, face.a)));
		if (n) prepared.push({ face, n, offset: dot(n, face.a) });
	}
	const found = new Map<string, CoplanarFinding>();
	for (let i = 0; i < prepared.length; i++)
		for (let j = i + 1; j < prepared.length; j++) {
			const p = prepared[i]!;
			const q = prepared[j]!;
			if (dot(p.n, q.n) < 0.999) continue;
			// Each of p's corners against q's plane: all within epsilon.
			const gaps = [p.face.a, p.face.b, p.face.c].map((v) => dot(q.n, v) - q.offset);
			if (gaps.some((g) => Math.abs(g) >= epsilon)) continue;
			// Into q's plane, in 2D.
			const e1 = unit(sub(q.face.b, q.face.a))!;
			const e2 = cross(q.n, e1);
			const flat = (v: V): P2 => [dot(sub(v, q.face.a), e1), dot(sub(v, q.face.a), e2)];
			const s = [p.face.a, p.face.b, p.face.c].map(flat);
			const t = [q.face.a, q.face.b, q.face.c].map(flat);
			if (!overlaps(s, t, 1e-3)) continue;
			const gap = gaps.reduce((x, y) => x + y, 0) / 3;
			const [front, back] = gap > 0 ? [p.face, q.face] : [q.face, p.face];
			const ordered = front.group !== back.group && front.layer !== back.layer;
			if (ordered) continue;
			const key = `${front.mesh} | ${back.mesh}`;
			if (!found.has(key))
				found.set(key, { front: front.mesh, back: back.mesh, gap: Math.abs(gap) });
		}
	return [...found.values()];
}
