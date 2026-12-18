// The green Queadluun-Rau's limbs (#2045, core/foes/rauRig), the pods' way
// (#653, render/podRig): the power armour's scan has no skeleton, so this
// gives it one at load, the kit file untouched. Each vertex is bound whole to
// one part (core rauPartOf: the body, or a side's upper arm, forearm, thigh,
// shank or foot, by where it sits on the model as loaded), and the parts turn
// about their joints. Skinned on the GPU: its draw calls stay what they were.
// Copies (a wave's escorts) share the weights and get their own skeleton.
//
// The scan's meshes hang under the glTF's own nodes (a scale of about 8.5
// and the loader's mirror), so the joints, measured in the model's frame (the
// dress node's), are carried into the meshes' own frame for the bones.
// Read only: the turns come from core's `rauLook`.
import { Bone } from '@babylonjs/core/Bones/bone';
import { Skeleton } from '@babylonjs/core/Bones/skeleton';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { BoundingInfo } from '@babylonjs/core/Culling/boundingInfo';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Geometry } from '@babylonjs/core/Meshes/geometry';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Node } from '@babylonjs/core/node';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import type { Vec3 } from '../core/math';
import {
	FOOT,
	FOREARM,
	RAU_PARTS,
	rauJoints,
	rauPartOf,
	SHANK,
	SIDE_START,
	THIGH,
	UPPER_ARM,
	type PartTurn,
	type RauLook
} from '../core/foes/rauRig';

/** The power armour's posable limbs. */
export interface RauRigView {
	/** Turns its parts as `look` (core rauLook) has them. Its body's attitude is the caller's. */
	pose(look: RauLook): void;
	/** Back to the scan as modelled. */
	rest(): void;
}

/** Metres a limb may swing from where it was modelled: room for it in the (unskinned) cull box. */
const REACH = 5;

interface Rigged {
	readonly skeleton: Skeleton;
	/** From the meshes' own frame to the model's, and back. */
	readonly toModel: Matrix;
	readonly toMesh: Matrix;
	/** REACH, in the meshes' own frame. */
	readonly reach: Vector3;
}

const rigs = new WeakMap<TransformNode, Rigged>();
const weighted = new WeakSet<Geometry>();

function isMesh(m: AbstractMesh): m is Mesh {
	return 'geometry' in m;
}

/** Every world matrix from the top of `node`'s tree down to it, computed afresh. */
function freshWorld(node: Node): Matrix {
	const chain: Node[] = [];
	for (let n: Node | null = node; n; n = n.parent) chain.unshift(n);
	let world = Matrix.Identity();
	for (const n of chain)
		if ('computeWorldMatrix' in n) world = (n as TransformNode).computeWorldMatrix(true);
	return world;
}

/** `mesh`'s own frame to `node`'s: its world, then back out of the node's. */
function meshToNode(mesh: AbstractMesh, node: TransformNode): Matrix {
	const nodeWorld = freshWorld(node).clone();
	const meshWorld = freshWorld(mesh).clone();
	return meshWorld.multiply(nodeWorld.invert());
}

function sameMatrix(a: Matrix, b: Matrix): boolean {
	const x = a.m;
	const y = b.m;
	for (let i = 0; i < 16; i++) if (Math.abs(x[i]! - y[i]!) > 1e-4) return false;
	return true;
}

/** Room in `mesh`'s cull box (not skinned) for its limbs to swing `reach` from where they were modelled. */
function widen(mesh: AbstractMesh, reach: Vector3) {
	const box = mesh.getBoundingInfo();
	mesh.setBoundingInfo(new BoundingInfo(box.minimum.subtract(reach), box.maximum.add(reach)));
}

/** Binds each vertex of `mesh`'s geometry to its part (once per geometry: copies share it). */
function weigh(mesh: Mesh, toModel: Matrix): boolean {
	const geometry = mesh.geometry;
	if (!geometry) return false;
	if (weighted.has(geometry)) return true;
	const positions = mesh.getVerticesData(VertexBuffer.PositionKind);
	if (!positions) return false;
	const n = positions.length / 3;
	const indices = new Float32Array(n * 4);
	const weights = new Float32Array(n * 4);
	const p = new Vector3();
	for (let i = 0; i < n; i++) {
		p.set(positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!);
		Vector3.TransformCoordinatesToRef(p, toModel, p);
		indices[i * 4] = rauPartOf(p.x, p.y);
		weights[i * 4] = 1;
	}
	mesh.setVerticesData(VertexBuffer.MatricesIndicesKind, indices, false);
	mesh.setVerticesData(VertexBuffer.MatricesWeightsKind, weights, false);
	weighted.add(geometry);
	return true;
}

/**
 * Rigs the power armour's scan hung under `node` (the dress node, in the
 * model's frame: upright, facing +z). Null if its meshes do not share one
 * frame (not the scan this was measured on): it stays rigid.
 */
export function rigRau(
	scene: Scene,
	node: TransformNode,
	meshes: readonly AbstractMesh[]
): RauRigView | null {
	const parts = meshes.filter((m): m is Mesh => isMesh(m) && m.getTotalVertices() > 0);
	if (!parts.length) return null;
	const toModel = meshToNode(parts[0]!, node);
	if (parts.some((m) => !sameMatrix(meshToNode(m, node), toModel))) return null;
	const toMesh = toModel.clone().invert();
	const skeleton = new Skeleton(`${node.name} limbs`, `${node.name} limbs`, scene);
	for (const name of RAU_PARTS) new Bone(name, skeleton, null, Matrix.Identity());
	// A metre in the model is this much of the meshes' own frame.
	const unit = 1 / Math.hypot(toModel.m[0]!, toModel.m[1]!, toModel.m[2]!);
	const reach = new Vector3(REACH * unit, REACH * unit, REACH * unit);
	for (const mesh of parts) {
		if (!weigh(mesh, toModel)) continue;
		mesh.skeleton = skeleton;
		mesh.numBoneInfluencers = 1;
		widen(mesh, reach);
	}
	const rigged = { skeleton, toModel, toMesh, reach };
	rigs.set(node, rigged);
	return view(rigged);
}

/** The limbs of `copy`, a clone of a rigged node (`source`): its own skeleton. Null if `source` has none. */
export function rigRauCopy(source: TransformNode, copy: TransformNode): RauRigView | null {
	const from = rigs.get(source);
	if (!from) return null;
	const skeleton = from.skeleton.clone(`${copy.name} limbs`, `${copy.name} limbs`);
	// A clone's box is measured again off its vertices: widened again for its limbs' swing.
	for (const mesh of copy.getChildMeshes(false))
		if (mesh.skeleton) {
			mesh.skeleton = skeleton;
			mesh.refreshBoundingInfo({ applySkeleton: false });
			widen(mesh, from.reach);
		}
	const rigged = { ...from, skeleton };
	rigs.set(copy, rigged);
	return view(rigged);
}

/** Whether `node` (a dress or its copy) has limbs. */
export function hasRauRig(node: TransformNode): boolean {
	return rigs.has(node);
}

const X = new Vector3(1, 0, 0);
const Z = new Vector3(0, 0, 1);
const qPitch = new Quaternion();
const qRoll = new Quaternion();
const qTurn = new Quaternion();
const turnM = new Matrix();
const there = new Matrix();
const back = new Matrix();
const scratch = new Matrix();
const scaleOut = new Vector3();
const spot = new Vector3();
const spin = new Quaternion();

/** A part's turn about `joint`, in the model's frame, then after `parent`'s: into `out`. */
function about(joint: Vec3, turn: PartTurn, parent: Matrix | null, out: Matrix): Matrix {
	Quaternion.RotationAxisToRef(X, turn.pitch, qPitch);
	Quaternion.RotationAxisToRef(Z, turn.roll, qRoll);
	// The pitch first, then the roll.
	qRoll.multiplyToRef(qPitch, qTurn);
	Matrix.FromQuaternionToRef(qTurn, turnM);
	Matrix.TranslationToRef(-joint.x, -joint.y, -joint.z, there);
	Matrix.TranslationToRef(joint.x, joint.y, joint.z, back);
	there.multiplyToRef(turnM, scratch);
	scratch.multiplyToRef(back, out);
	if (parent) {
		out.multiplyToRef(parent, scratch);
		out.copyFrom(scratch);
	}
	return out;
}

function view({ skeleton, toModel, toMesh }: Rigged): RauRigView {
	const bones = skeleton.bones;
	const joints = [rauJoints(0), rauJoints(1)];
	const inModel = RAU_PARTS.map(() => Matrix.Identity());
	const inMesh = new Matrix();
	const last = new Float32Array(RAU_PARTS.length * 2).fill(NaN);
	let resting = false;
	/** Sets bone `i` to `m`, a transform in the model's frame, carried into the meshes'. */
	function put(i: number, m: Matrix) {
		toModel.multiplyToRef(m, scratch);
		scratch.multiplyToRef(toMesh, inMesh);
		inMesh.decompose(scaleOut, spin, spot);
		bones[i]!.setRotationQuaternion(spin);
		bones[i]!.setPosition(spot);
	}
	return {
		pose(look) {
			let moved = false;
			for (let i = 1; i < RAU_PARTS.length; i++) {
				const t = look.parts[i];
				if (!t) continue;
				if (last[i * 2] !== t.pitch || last[i * 2 + 1] !== t.roll) moved = true;
				last[i * 2] = t.pitch;
				last[i * 2 + 1] = t.roll;
			}
			if (!moved && !resting) return;
			resting = false;
			for (const side of [0, 1] as const) {
				const at = SIDE_START[side];
				const j = joints[side]!;
				const part = (k: number) => look.parts[at + k] ?? { pitch: 0, roll: 0 };
				about(j.shoulder, part(UPPER_ARM), null, inModel[at + UPPER_ARM]!);
				about(j.elbow, part(FOREARM), inModel[at + UPPER_ARM]!, inModel[at + FOREARM]!);
				about(j.hip, part(THIGH), null, inModel[at + THIGH]!);
				about(j.knee, part(SHANK), inModel[at + THIGH]!, inModel[at + SHANK]!);
				about(j.ankle, part(FOOT), inModel[at + SHANK]!, inModel[at + FOOT]!);
			}
			for (let i = 1; i < RAU_PARTS.length; i++) put(i, inModel[i]!);
		},
		rest() {
			if (resting) return;
			resting = true;
			last.fill(NaN);
			const identity = Matrix.IdentityReadOnly;
			for (let i = 1; i < RAU_PARTS.length; i++) put(i, identity as Matrix);
		}
	};
}
