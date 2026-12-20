import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, describe, expect, it } from 'vitest';
import { placeUnder, POSE_SETTLE_FRAMES } from '../craftPose';
import { createCasterStandIn } from './standIn';

describe('createCasterStandIn (#795, #2230)', () => {
	let dispose = () => {};
	afterEach(() => dispose());

	it('waits POSE_SETTLE_FRAMES before baking and produces exact unit normals under glTF mirror and non-uniform scale', () => {
		const engine = new NullEngine();
		const scene = new Scene(engine);
		dispose = () => engine.dispose();
		new FreeCamera('cam', new Vector3(0, 0, -10), scene);

		const pivot = new TransformNode('Aircraft alignment', scene);
		const gltfRoot = new TransformNode('__root__', scene);
		gltfRoot.parent = pivot;
		gltfRoot.scaling.set(1, 1, -1); // glTF handedness mirror (det = -1)

		const mat = new StandardMaterial('doubleSided', scene);
		mat.backFaceCulling = false;

		const a = CreateBox('a', { size: 2 }, scene);
		a.material = mat;
		a.parent = gltfRoot;
		a.position.set(2, 1, -3);
		a.rotation.set(0.4, -0.6, 0.2);

		const b = CreateBox('b', { size: 1 }, scene);
		b.material = mat;
		b.parent = gltfRoot;
		b.position.set(-3, 2, 1);
		b.scaling.set(2, 0.5, 1); // non-uniform scaling path
		b.rotation.set(-0.3, 0.5, 0.1);

		const standIn = createCasterStandIn(scene, pivot, [a, b], () => true);

		// Frame 0 + sub-step frames stay null (live parts cast).
		scene.render();
		expect(standIn.mesh).toBeNull();
		for (let i = 0; i < POSE_SETTLE_FRAMES - 1; i++) scene.render();
		expect(standIn.mesh).toBeNull();

		// Settles on frame POSE_SETTLE_FRAMES.
		scene.render();
		expect(standIn.mesh).not.toBeNull();

		const normals = standIn.mesh!.getVerticesData(VertexBuffer.NormalKind)!;
		const checkPartNormals = (mesh: typeof a, vertOffset: number) => {
			const srcN = mesh.getVerticesData(VertexBuffer.NormalKind)!;
			const chain = new Matrix();
			placeUnder(mesh, pivot, chain);
			const invT = chain.clone().invert().transpose();
			for (let i = 0; i < srcN.length; i += 3) {
				const expected = Vector3.TransformNormal(
					new Vector3(srcN[i], srcN[i + 1], srcN[i + 2]),
					invT
				).normalize();
				const base = vertOffset * 3 + i;
				expect(normals[base]).toBeCloseTo(expected.x, 5);
				expect(normals[base + 1]).toBeCloseTo(expected.y, 5);
				expect(normals[base + 2]).toBeCloseTo(expected.z, 5);
			}
		};
		checkPartNormals(a, 0);
		checkPartNormals(b, a.getTotalVertices());

		// Hiding b excludes it from the stand-in's local bounding box.
		b.isVisible = false;
		scene.render();
		expect(standIn.mesh).toBeNull();
		for (let i = 0; i < POSE_SETTLE_FRAMES; i++) scene.render();
		expect(standIn.mesh).not.toBeNull();
		expect(standIn.mesh!.getBoundingInfo().boundingBox.minimum.x).toBeGreaterThan(0);

		standIn.dispose();
	});
});
