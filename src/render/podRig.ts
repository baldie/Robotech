// A battle pod's legs (#653, core/foes/podGait): #436's SD figure has no
// skeleton, so this gives it one at load. Each vertex is bound whole to one
// part (core bonesOf: the body, or a side's thigh, shank or foot; by where it
// sits, or for the Glaug, #663, by the piece it is part of), and the
// parts turn about their joints on the pod's own x axis. Skinned on the GPU:
// the pod's draw calls stay what they were, and a frame costs six bone turns
// a pod. Copies (the wave's escorts) share the weights and get their own skeleton.
import { Bone } from '@babylonjs/core/Bones/bone';
import { Skeleton } from '@babylonjs/core/Bones/skeleton';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { BoundingInfo } from '@babylonjs/core/Culling/boundingInfo';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Geometry } from '@babylonjs/core/Meshes/geometry';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { BONES, bonesOf, legOf, type PodPose, type PodRig } from '../core/foes/podGait';

/** A pod's posable legs. */
export interface PodRigView {
	/**
	 * Turns its parts to `pose` (core podPose), its body turned `gaze` rad on
	 * its hips (#805, core/foes/lookAround; positive toward its +x) with its
	 * legs held where they stand.
	 */
	pose(pose: PodPose, gaze?: number): void;
	/** Back to the figure as modelled (flying, or the walk off). */
	rest(): void;
}

/** Metres a foot may travel from where it was modelled. */
const REACH = 4;

const rigs = new WeakMap<TransformNode, { skeleton: Skeleton; rig: PodRig }>();
const weighted = new WeakSet<Geometry>();

function isMesh(m: AbstractMesh): m is Mesh {
	return 'geometry' in m;
}

/** Binds each vertex of `mesh`'s geometry to its part (once per geometry: copies share it). */
function weigh(mesh: Mesh, rig: PodRig): boolean {
	const geometry = mesh.geometry;
	if (!geometry) return false;
	if (weighted.has(geometry)) return true;
	const positions = mesh.getVerticesData(VertexBuffer.PositionKind);
	if (!positions) return false;
	const n = positions.length / 3;
	const parts = bonesOf(rig, positions, mesh.getIndices());
	const indices = new Float32Array(n * 4);
	const weights = new Float32Array(n * 4);
	for (let i = 0; i < n; i++) {
		indices[i * 4] = parts[i]!;
		weights[i * 4] = 1;
	}
	mesh.setVerticesData(VertexBuffer.MatricesIndicesKind, indices, false);
	mesh.setVerticesData(VertexBuffer.MatricesWeightsKind, weights, false);
	weighted.add(geometry);
	return true;
}

/**
 * Rigs a pod model hung under `node` (loadPodModel's meshes): a skeleton of
 * BONES at `rig`'s joints. Its meshes are in the model's own space (soles at
 * 0, front +z), which is where the rig's joints are measured.
 */
export function rigPod(
	scene: Scene,
	node: TransformNode,
	meshes: readonly AbstractMesh[],
	rig: PodRig
): PodRigView {
	const skeleton = new Skeleton(`${node.name} legs`, `${node.name} legs`, scene);
	const body = new Bone(BONES[0], skeleton, null, Matrix.Identity());
	for (const side of [1, 4]) {
		const { hip, knee, ankle } = legOf(rig, side === 1 ? 0 : 1);
		const thigh = new Bone(BONES[side]!, skeleton, body, Matrix.Translation(0, hip.y, hip.z));
		const shank = new Bone(
			BONES[side + 1]!,
			skeleton,
			thigh,
			Matrix.Translation(0, knee.y - hip.y, knee.z - hip.z)
		);
		new Bone(
			BONES[side + 2]!,
			skeleton,
			shank,
			Matrix.Translation(0, ankle.y - knee.y, ankle.z - knee.z)
		);
	}
	for (const mesh of meshes) {
		if (!isMesh(mesh) || !mesh.getTotalVertices()) continue;
		if (!weigh(mesh, rig)) continue;
		mesh.skeleton = skeleton;
		mesh.numBoneInfluencers = 1;
		// A stride carries a foot 4 m fore or aft of where it was modelled: room
		// for it, so a leg is not culled at the screen's edge (the box is not
		// skinned). Copies clone this box.
		const box = mesh.getBoundingInfo();
		const min = box.minimum.clone();
		const max = box.maximum.clone();
		min.z -= REACH;
		max.z += REACH;
		// ...and its body's look around (#805) swings its sides out.
		min.x -= REACH;
		max.x += REACH;
		max.y += REACH;
		mesh.setBoundingInfo(new BoundingInfo(min, max));
	}
	rigs.set(node, { skeleton, rig });
	return view(skeleton, rig);
}

/**
 * The legs of `copy`, a clone of a rigged pod's node (`source`): its own
 * skeleton, so each escort walks on its own. Null if `source` has no legs.
 */
export function rigCopy(source: TransformNode, copy: TransformNode): PodRigView | null {
	const from = rigs.get(source);
	if (!from) return null;
	const skeleton = from.skeleton.clone(`${copy.name} legs`, `${copy.name} legs`);
	for (const mesh of copy.getChildMeshes(false)) if (mesh.skeleton) mesh.skeleton = skeleton;
	rigs.set(copy, { skeleton, rig: from.rig });
	return view(skeleton, from.rig);
}

const turn = new Quaternion();
const yawed = new Quaternion();
const spot = new Vector3();

/**
 * Poses a skeleton's bones. The body turns about the vertical through its hips
 * (#805); each thigh is turned back by as much, and set where its hip now
 * sits in the turned body, so every leg part stands exactly where it would
 * with no turn: the feet stay planted.
 */
function view(skeleton: Skeleton, rig: PodRig): PodRigView {
	const body = skeleton.bones[0]!;
	const parts = skeleton.bones.slice(1);
	const hips = [legOf(rig, 0).hip, legOf(rig, 1).hip];
	// The pivot: midway between the hips, fore and aft.
	const pz = (hips[0]!.z + hips[1]!.z) / 2;
	const last = new Float32Array(6).fill(NaN);
	let lastGaze = 0;
	function set(i: number, t: number, force: boolean) {
		if (!force && last[i] === t) return;
		last[i] = t;
		turn.set(Math.sin(t / 2), 0, 0, Math.cos(t / 2));
		// Thighs (0 and 3) turn back against the body's look: about y by -gaze, after their own turn.
		if ((i === 0 || i === 3) && lastGaze !== 0) {
			const sy = -Math.sin(lastGaze / 2);
			const cy = Math.cos(lastGaze / 2);
			const sx = turn.x;
			const cx = turn.w;
			// (0, sy, 0, cy) * (sx, 0, 0, cx), Hamilton: the x turn first.
			yawed.set(cy * sx, cx * sy, -sy * sx, cy * cx);
			parts[i]!.setRotationQuaternion(yawed);
		} else parts[i]!.setRotationQuaternion(turn);
	}
	function look(gaze: number): boolean {
		if (gaze === lastGaze) return false;
		lastGaze = gaze;
		const s = Math.sin(gaze);
		const c = Math.cos(gaze);
		// The body: about y through (0, 0, pz).
		turn.set(0, Math.sin(gaze / 2), 0, Math.cos(gaze / 2));
		body.setRotationQuaternion(turn);
		const bx = -pz * s;
		const bz = pz * (1 - c);
		spot.set(bx, 0, bz);
		body.setPosition(spot);
		// Each thigh where its hip now sits in the turned body: Ry(-gaze)(hip - B).
		for (const side of [0, 1] as const) {
			const hip = hips[side]!;
			const dx = -bx;
			const dz = hip.z - bz;
			spot.set(dx * c - dz * s, hip.y, dx * s + dz * c);
			parts[side * 3]!.setPosition(spot);
		}
		return true;
	}
	return {
		pose(pose, gaze = 0) {
			const moved = look(gaze);
			for (let i = 0; i < 6; i++) set(i, pose.turns[i]!, moved && (i === 0 || i === 3));
		},
		rest() {
			const moved = look(0);
			for (let i = 0; i < 6; i++) set(i, 0, moved && (i === 0 || i === 3));
		}
	};
}
