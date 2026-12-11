/**
 * The craft's shadow in one draw (#795). The sun's cascades shadow only the
 * player's craft, cast by its own parts: about 170 meshes, one draw each, a
 * pass. While the craft holds a pose (flying straight, parked, standing, the
 * pilot out) its parts never move against each other, so the same triangles
 * can be drawn as one mesh hung on the flight pivot: the same depths, so the
 * same shadow, for a draw or two.
 *
 * Exactness first. Each frame every part's place under the pivot is composed
 * from its own nodes' local transforms (so the pivot flying about never
 * disturbs it) and compared with the pose the stand-in was baked in; with its
 * visibility. Anything different, the live parts draw that frame, and the
 * stand-in is baked again once the pose has held a frame: a transformation,
 * the gear or the canopy moving draws exactly as before. Parts that cut out by
 * alpha always draw live; parts that blend cast nothing either way.
 */
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Node } from '@babylonjs/core/node';
import type { Scene } from '@babylonjs/core/scene';
import { shadowOnly } from '../casters';

/** The layer no camera draws: only render targets, which ignore the mask, see it. */
const HIDDEN_FROM_CAMERAS = 0x10000000;

interface Part {
	readonly mesh: Mesh;
	/** Its positions and normals in its own space, and where they start in the stand-in. */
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

export function createCasterStandIn(
	scene: Scene,
	root: TransformNode,
	meshes: readonly AbstractMesh[],
	/** Whether the shadow pass can draw the stand-in yet (its effect compiled). */
	ready: (mesh: Mesh) => boolean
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
		const normals = mesh.getVerticesData(VertexBuffer.NormalKind);
		for (const i of mesh.getIndices()!) indices.push(vertices + i);
		parts.push({
			mesh,
			positions,
			normals: normals ? Float32Array.from(normals) : new Float32Array(count * 3),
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
	const bake = () => {
		for (const p of parts) {
			under(p.mesh, root, chain);
			const m = chain.m;
			chain.invertToRef(normal);
			normal.transposeToRef(normal);
			const n = normal.m;
			const base = p.offset * 3;
			const count = p.positions.length / 3;
			for (let i = 0; i < count; i++) {
				const o = base + i * 3;
				if (!p.shown) {
					// Hidden: every vertex at one point, nothing to rasterise.
					positions[o] = positions[o + 1] = positions[o + 2] = 0;
					normals[o] = 0;
					normals[o + 1] = 1;
					normals[o + 2] = 0;
					continue;
				}
				const x = p.positions[i * 3]!,
					y = p.positions[i * 3 + 1]!,
					z = p.positions[i * 3 + 2]!;
				positions[o] = x * m[0]! + y * m[4]! + z * m[8]! + m[12]!;
				positions[o + 1] = x * m[1]! + y * m[5]! + z * m[9]! + m[13]!;
				positions[o + 2] = x * m[2]! + y * m[6]! + z * m[10]! + m[14]!;
				const a = p.normals[i * 3]!,
					b = p.normals[i * 3 + 1]!,
					c = p.normals[i * 3 + 2]!;
				const nx = a * n[0]! + b * n[4]! + c * n[8]!;
				const ny = a * n[1]! + b * n[5]! + c * n[9]!;
				const nz = a * n[2]! + b * n[6]! + c * n[10]!;
				const l = Math.hypot(nx, ny, nz) || 1;
				normals[o] = nx / l;
				normals[o + 1] = ny / l;
				normals[o + 2] = nz / l;
			}
		}
		mesh.updateVerticesData(VertexBuffer.PositionKind, positions);
		mesh.updateVerticesData(VertexBuffer.NormalKind, normals);
		mesh.refreshBoundingInfo();
	};
	const check = () => {
		if (scene.getRenderId() === frame) return;
		frame = scene.getRenderId();
		let changed = false;
		for (const p of parts) {
			const shown = p.mesh.isEnabled() && p.mesh.isVisible && !p.mesh.isDisposed();
			const placed = under(p.mesh, root, chain);
			if (shown !== p.shown || !placed || !same(p.baked, chain)) {
				changed = true;
				p.shown = shown;
				p.baked.set(chain.m);
			}
		}
		if (changed) {
			// Moving: the live parts draw, until the pose holds.
			valid = false;
			moved = true;
		} else if (moved) {
			bake();
			moved = false;
		}
		// Not until the shadow pass can draw it: a frame without the shadow is a frame wrong.
		if (!moved && !valid) valid = ready(mesh);
	};
	const observer = scene.onBeforeRenderObservable.add(check);
	return {
		get mesh() {
			return valid && !root.isDisposed() ? mesh : null;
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
