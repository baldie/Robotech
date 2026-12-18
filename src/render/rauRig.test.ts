// The green Rau's limbs, skinned at load (#2045, render/rauRig): the bones
// turn its parts about their joints in the model's frame, even though its
// meshes hang under the glTF's own scale and the loader's mirror.
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RAU_PARTS, SIDE_START, THIGH, UPPER_ARM, type RauLook } from '../core/foes/rauRig';
import { rigRau, rigRauCopy } from './rauRig';

let engine: NullEngine;
let scene: Scene;
beforeEach(() => {
	engine = new NullEngine();
	scene = new Scene(engine);
});
afterEach(() => engine.dispose());

/** Points on the model (its frame: upright, +z front, x as loaded): a head, a right sole, a right hand. */
const HEAD = new Vector3(0, 7.5, -2);
const SOLE = new Vector3(1.8, -8, 0);
const HAND = new Vector3(7.2, 2.7, 4);

/**
 * The scan's shape as the loader gives it: a dress node, a root that mirrors
 * z (Babylon's glTF root), an asset node that scales by 8.5, and a mesh
 * whose vertices are in that scaled, mirrored frame.
 */
function scan() {
	const dress = new TransformNode('dress', scene);
	dress.rotationQuaternion = Quaternion.Identity();
	const root = new TransformNode('__root__', scene);
	root.parent = dress;
	root.rotationQuaternion = Quaternion.RotationAxis(new Vector3(0, 1, 0), Math.PI);
	root.scaling.set(1, 1, -1);
	const asset = new TransformNode('AssetRoot', scene);
	asset.parent = root;
	asset.scaling.setAll(8.5);
	asset.position.set(0.1, -0.2, 0.05);
	const mesh = new Mesh('scan', scene);
	mesh.parent = asset;
	// Each model point into the mesh's own frame.
	const toMesh = Matrix.Invert(
		mesh.computeWorldMatrix(true).multiply(Matrix.Invert(dress.computeWorldMatrix(true)))
	);
	const local = [HEAD, SOLE, HAND].map((p) => Vector3.TransformCoordinates(p, toMesh));
	const data = new VertexData();
	data.positions = local.flatMap((p) => [p.x, p.y, p.z]);
	data.indices = [0, 1, 2];
	data.applyToMesh(mesh);
	return { dress, mesh };
}

/** Where vertex `i` of `mesh` is drawn, in `dress`'s frame, skinned on the CPU as the GPU would. */
function drawn(mesh: Mesh, dress: TransformNode, i: number): Vector3 {
	const skeleton = mesh.skeleton!;
	skeleton.prepare(true);
	const bone = mesh.getVerticesData(VertexBuffer.MatricesIndicesKind)![i * 4]!;
	const p = mesh.getVerticesData(VertexBuffer.PositionKind)!;
	const v = new Vector3(p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!);
	const m = Matrix.FromArray(skeleton.getTransformMatrices(mesh), bone * 16);
	Vector3.TransformCoordinatesToRef(v, m, v);
	const toDress = mesh
		.computeWorldMatrix(true)
		.multiply(Matrix.Invert(dress.computeWorldMatrix(true)));
	return Vector3.TransformCoordinates(v, toDress);
}

function still(): RauLook {
	return { pitch: 0, roll: 0, parts: RAU_PARTS.map(() => ({ pitch: 0, roll: 0 })) };
}

describe('the green Rau is rigged at load (#2045)', () => {
	it('binds each vertex whole to its part, in the model frame', () => {
		const { dress, mesh } = scan();
		expect(rigRau(scene, dress, [mesh])).not.toBeNull();
		const bones = mesh.getVerticesData(VertexBuffer.MatricesIndicesKind)!;
		const weights = mesh.getVerticesData(VertexBuffer.MatricesWeightsKind)!;
		expect([bones[0], bones[4], bones[8]]).toEqual([0, SIDE_START[0] + 4, SIDE_START[0] + 1]);
		for (let i = 0; i < 3; i++) expect(weights[i * 4]).toBe(1);
		expect(mesh.numBoneInfluencers).toBe(1);
		expect(mesh.skeleton!.bones.length).toBe(RAU_PARTS.length);
	});

	it('at rest it is the scan as modelled', () => {
		const { dress, mesh } = scan();
		rigRau(scene, dress, [mesh])!.rest();
		expect(drawn(mesh, dress, 0).subtract(HEAD).length()).toBeLessThan(1e-3);
		expect(drawn(mesh, dress, 1).subtract(SOLE).length()).toBeLessThan(1e-3);
		expect(drawn(mesh, dress, 2).subtract(HAND).length()).toBeLessThan(1e-3);
	});

	it('a thigh turned back swings its foot back and up; the head stays; an arm forward lifts the hand', () => {
		const { dress, mesh } = scan();
		const rig = rigRau(scene, dress, [mesh])!;
		const look = still();
		look.parts[SIDE_START[0] + THIGH]!.pitch = 0.5;
		look.parts[SIDE_START[0] + UPPER_ARM]!.pitch = -0.4;
		rig.pose(look);
		const sole = drawn(mesh, dress, 1);
		expect(sole.z).toBeLessThan(SOLE.z - 3);
		expect(sole.y).toBeGreaterThan(SOLE.y + 0.5);
		expect(drawn(mesh, dress, 0).subtract(HEAD).length()).toBeLessThan(1e-3);
		expect(drawn(mesh, dress, 2).y).toBeGreaterThan(HAND.y + 0.5);
	});

	it('a copy poses on its own skeleton, sharing the weights', () => {
		const { dress, mesh } = scan();
		const rig = rigRau(scene, dress, [mesh])!;
		const copy = dress.instantiateHierarchy(null, { doNotInstantiate: true }) as TransformNode;
		const copied = rigRauCopy(dress, copy)!;
		const copyMesh = copy.getChildMeshes(false)[0] as Mesh;
		expect(copyMesh.skeleton).not.toBe(mesh.skeleton);
		expect(copyMesh.geometry).toBe(mesh.geometry);
		// Its cull box is widened for the limbs' swing, as the source's is.
		const size = (m: Mesh) => m.getBoundingInfo().boundingBox.extendSize.length();
		expect(size(copyMesh)).toBeCloseTo(size(mesh), 4);
		const look = still();
		look.parts[SIDE_START[0] + THIGH]!.pitch = 0.5;
		copied.pose(look);
		rig.rest();
		expect(drawn(copyMesh, copy, 1).z).toBeLessThan(SOLE.z - 3);
		expect(drawn(mesh, dress, 1).subtract(SOLE).length()).toBeLessThan(1e-3);
	});
});
