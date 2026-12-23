/**
 * The craft's shadow in one draw (#795, #2230). The sun's cascades shadow the
 * player's craft (and remote Veritechs, #2171), cast by its own parts: about
 * 170 meshes, one draw each, a pass. While a part group holds a pose its parts
 * never move against each other, so the same triangles can be drawn as one
 * mesh hung on the alignment pivot: the same depths, so the same shadow.
 *
 * Exactness first. Each frame every part's place under `root` is composed from
 * its own nodes' local transforms and compared with the pose the stand-in was
 * baked in, plus its visibility. Anything different, the live parts draw at
 * once, and the stand-in re-bakes only after the pose holds `settleFrames`
 * consecutive frames (#2230: sub-step render frames between fixed 60 Hz ticks
 * never trigger mid-animation re-bakes), a few parts a frame (bakeTurns.ts,
 * #2703) while the live parts still draw.
 */
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Node } from '@babylonjs/core/node';
import type { Scene } from '@babylonjs/core/scene';
import { takeBakeTurn, uploadVertices } from '../bakeTurns';
import { shadowOnly } from '../casters';
import { applyBounds, POSE_SETTLE_FRAMES } from '../craftPose';

/** The layer no camera draws: only render targets, which ignore the mask, see it. */
const HIDDEN_FROM_CAMERAS = 0x10000000;

/** What a vertex of it uploads: a position and a normal. */
const VERTEX_BYTES = 24;

interface Part {
	readonly mesh: Mesh;
	/** Its positions and pre-normalised normals in its own space, and where they start in the stand-in. */
	readonly positions: Float32Array;
	readonly normals: Float32Array;
	readonly offset: number;
	/** The pose it was baked in: its place under the root, and whether it showed. */
	readonly baked: Float32Array;
	shown: boolean;
}

export interface CasterStandIn {
	/** The stand-in for this frame's pose, or null while the pose is moving. */
	readonly mesh: Mesh | null;
	/** The live parts it stands for. */
	readonly parts: ReadonlySet<AbstractMesh>;
	dispose(): void;
}

/** Whether a part can go in: plain geometry, opaque, no skeleton or morphs, culled like the rest. */
function mergeable(mesh: AbstractMesh, culling: boolean): mesh is Mesh {
	if (!(mesh instanceof Mesh) || mesh.skeleton || mesh.morphTargetManager) return false;
	if (mesh.hasThinInstances || mesh.instances.length) return false;
	const m = mesh.material;
	if (!m || m.needAlphaTesting() || m.needAlphaBlending()) return false;
	if (m.backFaceCulling !== culling) return false;
	return !!mesh.getVerticesData(VertexBuffer.PositionKind) && !!mesh.getIndices()?.length;
}

const scratch = { s: new Vector3(), r: new Quaternion(), p: new Vector3(), local: new Matrix() };

/** Its place under `root`, from the local transforms between (false if something in between can't be composed). */
function under(node: Node, root: Node, out: Matrix): boolean {
	out.copyFrom(Matrix.IdentityReadOnly);
	let n: Node | null = node;
	while (n && n !== root) {
		const t = n as TransformNode;
		if (!t.position || !t.scaling) return false;
		// A pivot, a billboard or an infinite distance: not plain local transforms.
		if (t.billboardMode || t.infiniteDistance || !t.getPivotMatrix().isIdentity()) return false;
		const q = t.rotationQuaternion ?? Quaternion.FromEulerVectorToRef(t.rotation, scratch.r);
		Matrix.ComposeToRef(t.scaling, q, t.position, scratch.local);
		out.multiplyToRef(scratch.local, out);
		n = n.parent;
	}
	return n === root;
}

function same(a: Float32Array, b: Matrix): boolean {
	const m = b.m;
	for (let i = 0; i < 16; i++) if (a[i] !== m[i]) return false;
	return true;
}

function normalizeCopy(raw: ArrayLike<number> | null, count: number): Float32Array {
	const out = new Float32Array(count * 3);
	if (!raw) return out;
	for (let i = 0; i < count; i++) {
		const o = i * 3;
		const x = raw[o]!,
			y = raw[o + 1]!,
			z = raw[o + 2]!;
		const l = Math.hypot(x, y, z);
		if (l > 0) {
			out[o] = x / l;
			out[o + 1] = y / l;
			out[o + 2] = z / l;
		}
	}
	return out;
}

export function createCasterStandIn(
	scene: Scene,
	root: TransformNode,
	meshes: readonly AbstractMesh[],
	/** Whether the shadow pass can draw the stand-in yet (its effect compiled). */
	ready: (mesh: Mesh) => boolean,
	settleFrames = POSE_SETTLE_FRAMES
): CasterStandIn {
	// Only parts drawn both sides: a culled face's side would turn with the baked mirror.
	const culling = false;
	const parts: Part[] = [];
	let vertices = 0;
	const indices: number[] = [];
	const chain = new Matrix();
	for (const mesh of meshes) {
		if (!mergeable(mesh, culling) || !under(mesh, root, chain)) continue;
		const positions = Float32Array.from(mesh.getVerticesData(VertexBuffer.PositionKind)!);
		const count = positions.length / 3;
		const normals = normalizeCopy(mesh.getVerticesData(VertexBuffer.NormalKind), count);
		for (const i of mesh.getIndices()!) indices.push(vertices + i);
		parts.push({
			mesh,
			positions,
			normals,
			offset: vertices,
			baked: new Float32Array(16).fill(NaN),
			shown: false
		});
		vertices += count;
	}
	const set = new Set<AbstractMesh>(parts.map((p) => p.mesh));
	if (parts.length < 2) return { mesh: null, parts: new Set(), dispose() {} };

	const mesh = new Mesh('Craft shadow stand-in', scene);
	shadowOnly(scene).add(mesh);
	const positions = new Float32Array(vertices * 3);
	const normals = new Float32Array(vertices * 3);
	mesh.setVerticesData(VertexBuffer.PositionKind, positions, true, 3);
	mesh.setVerticesData(VertexBuffer.NormalKind, normals, true, 3);
	mesh.setIndices(indices, vertices);
	mesh.parent = root;
	mesh.layerMask = HIDDEN_FROM_CAMERAS;
	mesh.isPickable = false;
	mesh.receiveShadows = false;
	const material = new StandardMaterial('Craft shadow stand-in', scene);
	material.backFaceCulling = culling;
	mesh.material = material;

	const normal = new Matrix();
	let frame = -1;
	let valid = false;
	let moved = true;
	let held = 0;
	let anyShown = false;

	/** The next part to bake (#2703), and the pose's bounds so far. */
	let next = 0;
	let minX = Infinity,
		minY = Infinity,
		minZ = Infinity;
	let maxX = -Infinity,
		maxY = -Infinity,
		maxZ = -Infinity;
	let anchorX = 0,
		anchorY = 0,
		anchorZ = 0;

	/** Clears the bounds and finds where the hidden parts collapse to: the first shown vertex. */
	const startBake = () => {
		next = 0;
		minX = minY = minZ = Infinity;
		maxX = maxY = maxZ = -Infinity;
		let anchored = false;
		for (const p of parts) {
			if (!p.shown || !p.positions.length) continue;
			under(p.mesh, root, chain);
			const m = chain.m;
			const x = p.positions[0]!,
				y = p.positions[1]!,
				z = p.positions[2]!;
			anchorX = x * m[0]! + y * m[4]! + z * m[8]! + m[12]!;
			anchorY = x * m[1]! + y * m[5]! + z * m[9]! + m[13]!;
			anchorZ = x * m[2]! + y * m[6]! + z * m[10]! + m[14]!;
			anchored = true;
			break;
		}
		anyShown = anchored;
	};

	/** Bakes the parts this frame's turn allows; true once the last is in. */
	const bakeSome = (): boolean => {
		if (next === 0) startBake();
		if (!anyShown) {
			applyBounds(mesh, Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity);
			return true;
		}
		const first = next;
		for (; next < parts.length; next++) {
			const p = parts[next]!;
			const base = p.offset * 3;
			const count = p.positions.length / 3;
			if (!takeBakeTurn(scene, count * VERTEX_BYTES)) break;
			if (!p.shown) {
				// Hidden: collapsed onto one shown vertex so it rasterises nothing and never inflates bounds.
				for (let i = 0; i < count; i++) {
					const o = base + i * 3;
					positions[o] = anchorX;
					positions[o + 1] = anchorY;
					positions[o + 2] = anchorZ;
					normals[o] = 0;
					normals[o + 1] = 1;
					normals[o + 2] = 0;
				}
				continue;
			}
			under(p.mesh, root, chain);
			const m = chain.m;
			const m0 = m[0]!,
				m1 = m[1]!,
				m2 = m[2]!;
			const m4 = m[4]!,
				m5 = m[5]!,
				m6 = m[6]!;
			const m8 = m[8]!,
				m9 = m[9]!,
				m10 = m[10]!;
			const m12 = m[12]!,
				m13 = m[13]!,
				m14 = m[14]!;
			const s0 = m0 * m0 + m1 * m1 + m2 * m2;
			const s1 = m4 * m4 + m5 * m5 + m6 * m6;
			const s2 = m8 * m8 + m9 * m9 + m10 * m10;
			const d01 = m0 * m4 + m1 * m5 + m2 * m6;
			const d02 = m0 * m8 + m1 * m9 + m2 * m10;
			const d12 = m4 * m8 + m5 * m9 + m6 * m10;
			const tol = 1e-4 * s0;
			const uniformOrtho =
				s0 > 1e-12 &&
				Math.abs(s1 - s0) <= tol &&
				Math.abs(s2 - s0) <= tol &&
				Math.abs(d01) <= tol &&
				Math.abs(d02) <= tol &&
				Math.abs(d12) <= tol;
			if (uniformOrtho) {
				// Orthogonal 3x3 (including glTF z=-1 mirror) with uniform scale s:
				// (A^-1)^T / s = Q, preserving unit normal length with zero per-vertex hypot.
				const invS = 1 / Math.sqrt(s0);
				const n0 = m0 * invS,
					n1 = m1 * invS,
					n2 = m2 * invS;
				const n4 = m4 * invS,
					n5 = m5 * invS,
					n6 = m6 * invS;
				const n8 = m8 * invS,
					n9 = m9 * invS,
					n10 = m10 * invS;
				for (let i = 0; i < count; i++) {
					const o = base + i * 3;
					const s = i * 3;
					const x = p.positions[s]!,
						y = p.positions[s + 1]!,
						z = p.positions[s + 2]!;
					const px = x * m0 + y * m4 + z * m8 + m12;
					const py = x * m1 + y * m5 + z * m9 + m13;
					const pz = x * m2 + y * m6 + z * m10 + m14;
					positions[o] = px;
					positions[o + 1] = py;
					positions[o + 2] = pz;
					if (px < minX) minX = px;
					if (py < minY) minY = py;
					if (pz < minZ) minZ = pz;
					if (px > maxX) maxX = px;
					if (py > maxY) maxY = py;
					if (pz > maxZ) maxZ = pz;
					const a = p.normals[s]!,
						b = p.normals[s + 1]!,
						c = p.normals[s + 2]!;
					normals[o] = a * n0 + b * n4 + c * n8;
					normals[o + 1] = a * n1 + b * n5 + c * n9;
					normals[o + 2] = a * n2 + b * n6 + c * n10;
				}
			} else {
				chain.invertToRef(normal);
				normal.transposeToRef(normal);
				const n = normal.m;
				for (let i = 0; i < count; i++) {
					const o = base + i * 3;
					const s = i * 3;
					const x = p.positions[s]!,
						y = p.positions[s + 1]!,
						z = p.positions[s + 2]!;
					const px = x * m0 + y * m4 + z * m8 + m12;
					const py = x * m1 + y * m5 + z * m9 + m13;
					const pz = x * m2 + y * m6 + z * m10 + m14;
					positions[o] = px;
					positions[o + 1] = py;
					positions[o + 2] = pz;
					if (px < minX) minX = px;
					if (py < minY) minY = py;
					if (pz < minZ) minZ = pz;
					if (px > maxX) maxX = px;
					if (py > maxY) maxY = py;
					if (pz > maxZ) maxZ = pz;
					const a = p.normals[s]!,
						b = p.normals[s + 1]!,
						c = p.normals[s + 2]!;
					const nx = a * n[0]! + b * n[4]! + c * n[8]!;
					const ny = a * n[1]! + b * n[5]! + c * n[9]!;
					const nz = a * n[2]! + b * n[6]! + c * n[10]!;
					const l = Math.hypot(nx, ny, nz) || 1;
					normals[o] = nx / l;
					normals[o + 1] = ny / l;
					normals[o + 2] = nz / l;
				}
			}
		}
		if (next > first) {
			const last = parts[next - 1]!;
			const from = parts[first]!.offset;
			const to = last.offset + last.positions.length / 3;
			uploadVertices(mesh, VertexBuffer.PositionKind, positions, from, to);
			uploadVertices(mesh, VertexBuffer.NormalKind, normals, from, to);
		}
		if (next < parts.length) return false;
		applyBounds(mesh, minX, minY, minZ, maxX, maxY, maxZ);
		return true;
	};

	const check = () => {
		if (scene.getRenderId() === frame) return;
		frame = scene.getRenderId();
		let changed = false;
		let placeable = true;
		for (const p of parts) {
			const shown = p.mesh.isEnabled() && p.mesh.isVisible && !p.mesh.isDisposed();
			const placed = under(p.mesh, root, chain);
			if (!placed) placeable = false;
			if (shown !== p.shown || !placed || !same(p.baked, chain)) {
				changed = true;
				p.shown = shown;
				p.baked.set(chain.m);
			}
		}
		if (!placeable || changed) {
			// Moving: the live parts draw, until the pose settles across fixed steps.
			held = 0;
			valid = false;
			moved = true;
			next = 0;
		} else {
			held++;
			if (moved && held >= settleFrames && bakeSome()) moved = false;
		}
		// Not until the shadow pass can draw it: a frame without the shadow is a frame wrong.
		if (!moved && !valid) valid = ready(mesh);
	};
	const observer = scene.onBeforeRenderObservable.add(check);
	return {
		get mesh() {
			return valid && anyShown && !root.isDisposed() ? mesh : null;
		},
		parts: set,
		dispose() {
			scene.onBeforeRenderObservable.remove(observer);
			shadowOnly(scene).delete(mesh);
			mesh.dispose();
			material.dispose();
		}
	};
}
