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
import {
	BONES,
	bodyFrame,
	bonesOf,
	legOf,
	thighUnder,
	type BodyFrame,
	type PodPose,
	type PodRig
} from '../core/foes/podGait';

/** A pod's posable legs. */
export interface PodRigView {
	/**
	 * Turns its parts to `pose` (core podPose), its body turned `gaze` rad on
	 * its hips (#805, core/foes/lookAround; positive toward its +x) with its
	 * legs held where they stand, and tilted `pitch` rad nose up (#1394,
	 * core/foes/mien) about its hips.
	 */
	pose(pose: PodPose, gaze?: number, pitch?: number, tilt?: number): void;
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
 * (#805) and tilts about the line between them (#1394); each thigh is turned
 * back by as much (core/foes/podGait thighUnder), and set where its hip now
 * sits in the turned body, so every leg part stands exactly where it would
 * with no turn: the feet stay planted.
 */
function view(skeleton: Skeleton, rig: PodRig): PodRigView {
	const body = skeleton.bones[0]!;
	const parts = skeleton.bones.slice(1);
	const hips = [legOf(rig, 0).hip, legOf(rig, 1).hip];
	// The pivot: midway between the hips.
	const pivot = { y: (hips[0]!.y + hips[1]!.y) / 2, z: (hips[0]!.z + hips[1]!.z) / 2 };
	const last = new Float32Array(6).fill(NaN);
	let lastGaze = 0;
	let lastPitch = 0;
	let lastTilt = 0;
	let frame: BodyFrame = bodyFrame(0, 0, pivot);
	function set(i: number, t: number, force: boolean) {
		if (!force && last[i] === t) return;
		last[i] = t;
		// Thighs (0 and 3) turn back against the body's turn, after their own.
		if ((i === 0 || i === 3) && (lastGaze !== 0 || lastPitch !== 0 || lastTilt !== 0)) {
			const q = thighUnder(frame, hips[i === 0 ? 0 : 1]!, t).turn;
			yawed.set(q.x, q.y, q.z, q.w);
			parts[i]!.setRotationQuaternion(yawed);
		} else {
			turn.set(Math.sin(t / 2), 0, 0, Math.cos(t / 2));
			parts[i]!.setRotationQuaternion(turn);
		}
	}
	function look(gaze: number, pitch: number, tilt = 0): boolean {
		if (gaze === lastGaze && pitch === lastPitch && tilt === lastTilt) return false;
		lastGaze = gaze;
		lastPitch = pitch;
		lastTilt = tilt;
		frame = bodyFrame(gaze, pitch, pivot, tilt);
		turn.set(frame.turn.x, frame.turn.y, frame.turn.z, frame.turn.w);
		body.setRotationQuaternion(turn);
		spot.set(frame.at.x, frame.at.y, frame.at.z);
		body.setPosition(spot);
		// Each thigh where its hip now sits in the turned body.
		for (const side of [0, 1] as const) {
			const at = thighUnder(frame, hips[side]!, 0).at;
			spot.set(at.x, at.y, at.z);
			parts[side * 3]!.setPosition(spot);
		}
		return true;
	}
	return {
		pose(pose, gaze = 0, pitch = 0, tilt = 0) {
			const moved = look(gaze, pitch, tilt);
			for (let i = 0; i < 6; i++) set(i, pose.turns[i]!, moved && (i === 0 || i === 3));
		},
		rest() {
			const moved = look(0, 0);
			for (let i = 0; i < 6; i++) set(i, 0, moved && (i === 0 || i === 3));
		}
	};
}
